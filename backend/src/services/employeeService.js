import { badRequest, notFound } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';
import { buildPagination, parsePagination } from '../lib/pagination.js';
import { escapeRegex, isObjectId } from '../lib/validation.js';
import { AttendanceLog, Department, Employee, Preset, Schedule, Shift } from '../models/index.js';
import { validateEmployee } from '../validators/employeeValidator.js';
import { attachUnmatchedPunches } from './attendanceService.js';
import { assertInScope, findByIdOr404 } from './common.js';
import { deleteFiles, employeeFileIds, openFile } from './fileService.js';

/** Fields a client may sort by (?sortBy=). Anything else is a 400 — no arbitrary field names reach MongoDB. */
const SORTABLE = {
  name: 'name',
  lastName: 'lastName',
  idNo: 'idNo',
  position: 'position',
  status: 'status',
  dateHired: 'dateHired',
  dateOfBirth: 'dateOfBirth',
  createdAt: 'createdAt',
};
const SEARCHABLE = ['name', 'idNo', 'position', 'address'];

/**
 * What a role WITHOUT Employees "view" receives: just what the always-open dashboard and the
 * schedule screens use (names, department, position, status, the dates behind age/tenure/
 * birthday/license alerts, leave balance). Address, license number, attachments and the detailed
 * histories are only for roles that may open the Employees pages.
 */
const DIRECTORY_FIELDS = [
  'idNo', 'firstName', 'middleName', 'lastName', 'name', 'departmentId', 'position', 'status', 'statusDate',
  'sex', 'dateOfBirth', 'dateHired', 'licenseValidUntil', 'leaveCredits', 'positionHistory',
  'shiftCodeIds', // the schedule offers each person only their own shift codes
  'shiftRanges', // …and their times of those codes (Home's "on duty now")
  'idPicture', // metadata only — the photo itself is served by GET /employees/:id/photo
].join(' ');

/** A single query-string value as text (a repeated parameter like ?q=a&q=b is rejected). */
function queryText(query, key, max = 100) {
  const value = query[key];
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw badRequest(`Invalid ${key} parameter.`, { [key]: `Must be text of at most ${max} characters.` });
  return value.trim();
}

/** The Mongo filter for the list's search/filter parameters, intersected with the caller's department scope. */
async function buildFilter(query, scope) {
  const fields = {};
  const search = queryText(query, 'search');
  const department = queryText(query, 'department', 24);
  const status = queryText(query, 'status', 60);
  const departmentIdsRaw = queryText(query, 'departmentIds', 24 * 200 + 200);

  if (department && department !== 'all' && !isObjectId(department)) fields.department = 'Must be a department id.';
  const departmentIds = departmentIdsRaw ? departmentIdsRaw.split(',').map((s) => s.trim()).filter(Boolean) : null;
  if (departmentIds && !departmentIds.every(isObjectId)) fields.departmentIds = 'Must be a comma-separated list of department ids.';
  if (Object.keys(fields).length > 0) throw badRequest('Invalid filter parameters.', fields);

  const and = [];
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    and.push({ $or: SEARCHABLE.map((field) => ({ [field]: pattern })) });
  }
  if (department && department !== 'all') {
    // A main department also matches its sub-departments.
    const subs = await Department.find({ parentId: department }, { _id: 1 }).lean();
    and.push({ departmentId: { $in: [department, ...subs.map((d) => d._id)] } });
  }
  if (status && status !== 'all') and.push({ status });

  // A client may narrow the list to some departments; the session's scope is always applied on top.
  let allowed = departmentIds ? new Set(departmentIds) : null;
  if (scope) allowed = allowed ? new Set([...allowed].filter((id) => scope.has(id))) : scope;
  if (allowed) and.push({ departmentId: { $in: [...allowed] } });

  return and.length > 0 ? { $and: and } : {};
}

function parseSort(query) {
  const sortBy = queryText(query, 'sortBy', 30) || 'createdAt';
  const sortOrder = queryText(query, 'sortOrder', 4) || 'asc';
  const fields = {};
  if (!SORTABLE[sortBy]) fields.sortBy = `Must be one of: ${Object.keys(SORTABLE).join(', ')}.`;
  if (!['asc', 'desc'].includes(sortOrder)) fields.sortOrder = 'Must be asc or desc.';
  if (Object.keys(fields).length > 0) throw badRequest('Invalid sort parameters.', fields);
  const direction = sortOrder === 'desc' ? -1 : 1;
  return { [SORTABLE[sortBy]]: direction, _id: direction }; // _id breaks ties so pages never overlap
}

/**
 * GET /employees — paginated, searched, filtered and sorted entirely in MongoDB. `fullRecords`
 * is false for roles without Employees "view": they get DIRECTORY_FIELDS only.
 */
export async function listEmployees(query, scope, { fullRecords = true } = {}) {
  const { page, limit, skip } = parsePagination(query);
  const sort = parseSort(query);
  const filter = await buildFilter(query, scope);

  const find = Employee.find(filter).collation({ locale: 'en' }).sort(sort).skip(skip).limit(limit);
  if (!fullRecords) find.select(DIRECTORY_FIELDS);
  const [data, total] = await Promise.all([
    find,
    Employee.countDocuments(filter),
  ]);
  return { data, pagination: buildPagination({ page, limit, total }) };
}

export async function getEmployee(id, scope) {
  const employee = await findByIdOr404(Employee, id, 'Employee');
  assertInScope(scope, employee.departmentId, 'This employee belongs to a department you are not assigned to.');
  return employee;
}

/**
 * The employee's ID picture, for avatars — visible wherever their name is (any signed-in user,
 * within their department scope), unlike their other attachments. Only ever an image; 404 when
 * there's none.
 */
export async function openEmployeePhoto(id, scope) {
  const employee = await getEmployee(id, scope);
  const fileId = employee.idPicture?.fileId;
  if (!fileId) throw notFound('Photo');
  const stored = await openFile(String(fileId));
  if (!stored.file.metadata?.contentType?.startsWith('image/')) {
    stored.stream.destroy();
    throw notFound('Photo');
  }
  return stored;
}

export async function createEmployee(body, scope) {
  const fields = await validateEmployee(body, null);
  assertInScope(scope, fields.departmentId, 'You can only add employees to your assigned departments.');
  const employee = await Employee.create(fields);
  await attachEarlierPunches();
  return employee;
}

/**
 * Biometric punches (fingerprint, face, card) that arrived before anyone had their User ID go to whoever has it now (a new
 * hire enrolled on the device first, an ID number fixed). The employee is already saved, so a
 * failure here is only logged.
 */
async function attachEarlierPunches() {
  try {
    await attachUnmatchedPunches();
  } catch (error) {
    logger.error('Could not attach earlier biometric punches', error);
  }
}

export async function updateEmployee(id, body, scope) {
  const employee = await getEmployee(id, scope);
  const fields = await validateEmployee(body, employee);
  assertInScope(scope, fields.departmentId, 'You can only move employees within your assigned departments.');

  const filesBefore = employeeFileIds(employee);
  employee.set(fields);
  await employee.save();

  // Attachments that were replaced or removed are deleted from storage.
  const filesAfter = new Set(employeeFileIds(employee));
  await deleteFiles(filesBefore.filter((fileId) => !filesAfter.has(fileId)));
  await attachEarlierPunches();
  return employee;
}

/**
 * Deleting an employee also deletes their shifts, biometric punches and attachments, and takes
 * them off every schedule and preset roster (and signatory list) — references are removed first so
 * nothing is ever left pointing at a missing employee. Punches still on a device can be sent again
 * (Settings › Biometric devices › Fetch from device): they come back unmatched, or to whoever
 * has that User ID by then.
 */
export async function deleteEmployee(id, scope) {
  const employee = await getEmployee(id, scope);
  const pull = { $pull: { employeeIds: employee._id, signatoryIds: employee._id } };
  await Schedule.updateMany({ $or: [{ employeeIds: employee._id }, { signatoryIds: employee._id }] }, pull);
  await Preset.updateMany({ $or: [{ employeeIds: employee._id }, { signatoryIds: employee._id }] }, pull);
  await Shift.deleteMany({ employeeId: employee._id });
  await AttendanceLog.deleteMany({ employeeId: employee._id });
  await employee.deleteOne();
  await deleteFiles(employeeFileIds(employee));
}
