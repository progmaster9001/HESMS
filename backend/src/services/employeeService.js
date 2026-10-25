import { badRequest, notFound } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';
import { buildPagination, parsePagination } from '../lib/pagination.js';
import { escapeRegex, isObjectId } from '../lib/validation.js';
import { AttendanceLog, Department, Employee, Position, Preset, Schedule, Shift, Status } from '../models/index.js';
import { validateEmployee } from '../validators/employeeValidator.js';
import { attachUnmatchedPunches } from './attendanceService.js';
import { assertInScope, findByIdOr404 } from './common.js';
import { getSettings } from './settingsService.js';
import { deleteFiles, employeeFileIds, openFile } from './fileService.js';

/**
 * What a client may sort by (?sortBy=) → [the stored field, whether its order runs opposite]. Anything
 * else is a 400 — no arbitrary field names reach MongoDB. Age is the date of birth backwards (youngest
 * first); employment is Probationary, Regular, then Ended (sortByEmployment). Department sorts by the
 * department's name (sortByDepartment); license puts missing license numbers first (sortByLicense).
 */
const SORTABLE = {
  name: ['name'],
  lastName: ['lastName'],
  idNo: ['idNo'],
  sex: ['sex'],
  position: ['position'],
  status: ['status'],
  dateHired: ['dateHired'],
  dateOfBirth: ['dateOfBirth'],
  age: ['dateOfBirth', true],
  employment: ['dateHired'], // the order itself is sortByEmployment's
  department: ['departmentId'],
  license: ['licenseNumber'],
  createdAt: ['createdAt'],
};
/** Text compared as people read it: "E-2" before "E-10", letters regardless of case. */
const COLLATION = { locale: 'en', numericOrdering: true };
const SEARCHABLE = ['name', 'idNo', 'position', 'address'];
/** Searched too for roles with Employees "view" (they aren't in DIRECTORY_FIELDS). Mobile numbers by their digits. */
const SEARCHABLE_FULL = ['licenseNumber', 'email'];

/** The Employees list's quick filters (?employment=, ?license=) — its count chips. */
const EMPLOYMENT_FILTERS = ['probationary', 'regular', 'ended'];
const LICENSE_FILTERS = ['missing', 'expiring', 'expired'];

/**
 * What a role WITHOUT Employees "view" receives: just what the always-open dashboard and the
 * schedule screens use (names, department, position, status, the dates behind age/tenure/
 * birthday/license alerts, leave balance). Address, license number, attachments and the detailed
 * histories are only for roles that may open the Employees pages.
 */
const DIRECTORY_FIELDS = [
  'idNo', 'firstName', 'middleName', 'lastName', 'nameSuffix', 'name', 'departmentId', 'position', 'status', 'statusDate',
  'sex', 'dateOfBirth', 'dateHired', 'licenseValidUntil', 'leaveCredits', 'positionHistory',
  'shiftCodeIds', // the schedule offers each person only their own shift codes
  'scheduleDepartmentIds', // …and puts them on other departments' schedules when asked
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
async function buildFilter(query, scope, { fullRecords = true } = {}) {
  const fields = {};
  const search = queryText(query, 'search');
  // One department id, or several, comma-separated (each with its sub-departments).
  const department = queryText(query, 'department', 24 * 200 + 200);
  const status = queryText(query, 'status', 60);
  const departmentIdsRaw = queryText(query, 'departmentIds', 24 * 200 + 200);

  const departments = department && department !== 'all' ? department.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (!departments.every(isObjectId)) fields.department = 'Must be department ids.';
  const departmentIds = departmentIdsRaw ? departmentIdsRaw.split(',').map((s) => s.trim()).filter(Boolean) : null;
  if (departmentIds && !departmentIds.every(isObjectId)) fields.departmentIds = 'Must be a comma-separated list of department ids.';
  if (Object.keys(fields).length > 0) throw badRequest('Invalid filter parameters.', fields);

  const and = [];
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    const or = [...SEARCHABLE, ...(fullRecords ? SEARCHABLE_FULL : [])].map((field) => ({ [field]: pattern }));
    // "0917 123", "0917-123…": a mobile number is matched by its digits, however it was typed.
    const digits = search.replace(/\D/g, '');
    if (fullRecords && digits.length >= 3 && /^[\d\s()+-]+$/.test(search)) or.push({ mobileNumber: new RegExp(digits) });
    and.push({ $or: or });
  }
  if (departments.length > 0) {
    // A main department also matches its sub-departments.
    const subs = await Department.find({ parentId: { $in: departments } }, { _id: 1 }).lean();
    and.push({ departmentId: { $in: [...departments, ...subs.map((d) => d._id)] } });
  }
  if (status && status !== 'all') and.push({ status });

  // A client may narrow the list to some departments; the session's scope is always applied on top.
  let allowed = departmentIds ? new Set(departmentIds) : null;
  if (scope) allowed = allowed ? new Set([...allowed].filter((id) => scope.has(id))) : scope;
  if (allowed) and.push({ departmentId: { $in: [...allowed] } });

  return and.length > 0 ? { $and: and } : {};
}

/** 'YYYY-MM-DD' (local) of `date`, `days` later. */
function dayKey(date, days = 0) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The conditions behind the quick filters, as the list shows them (the frontend's employmentLabel and
 * getLicenseStatus): employment Probationary / Regular / Ended, and a license that's missing (a
 * position that needs one, no number), expiring (within Configuration's warning days) or expired.
 */
async function quickConditions(today = new Date()) {
  const [ending, licensed, policy] = await Promise.all([
    Status.find({ endsEmployment: true }, { name: 1 }).lean(),
    Position.find({ requiresLicense: true }, { name: 1 }).lean(),
    getSettings('policy'),
  ]);
  const endedNames = ending.map((s) => s.name);
  const regularBy = regularIfHiredBy(today);
  const todayKey = dayKey(today);
  return {
    employment: {
      probationary: { status: { $nin: endedNames }, dateHired: { $gt: regularBy } },
      regular: { status: { $nin: endedNames }, dateHired: { $ne: '', $lte: regularBy } },
      ended: { status: { $in: endedNames } },
    },
    license: {
      missing: { position: { $in: licensed.map((p) => p.name) }, licenseNumber: { $in: ['', null] } },
      expiring: { licenseValidUntil: { $gte: todayKey, $lte: dayKey(today, policy.licenseExpiryWarningDays) } },
      expired: { licenseValidUntil: { $ne: '', $lt: todayKey } },
    },
  };
}

/** ?employment= and ?license= (one value each, or none), checked. License filters need full records. */
function parseQuickFilters(query, fullRecords) {
  const employment = queryText(query, 'employment', 20);
  const license = queryText(query, 'license', 20);
  const fields = {};
  if (employment && !EMPLOYMENT_FILTERS.includes(employment)) fields.employment = `Must be one of: ${EMPLOYMENT_FILTERS.join(', ')}.`;
  if (license && !LICENSE_FILTERS.includes(license)) fields.license = `Must be one of: ${LICENSE_FILTERS.join(', ')}.`;
  if (Object.keys(fields).length > 0) throw badRequest('Invalid filter parameters.', fields);
  // Who's missing a license number would give the numbers away.
  if (license && !fullRecords) throw badRequest('Filtering by license needs the Employees view privilege.');
  return { employment, license };
}

function parseSort(query) {
  const sortBy = queryText(query, 'sortBy', 30) || 'createdAt';
  const sortOrder = queryText(query, 'sortOrder', 4) || 'asc';
  const fields = {};
  if (!SORTABLE[sortBy]) fields.sortBy = `Must be one of: ${Object.keys(SORTABLE).join(', ')}.`;
  if (!['asc', 'desc'].includes(sortOrder)) fields.sortOrder = 'Must be asc or desc.';
  if (Object.keys(fields).length > 0) throw badRequest('Invalid sort parameters.', fields);
  const [field, opposite] = SORTABLE[sortBy];
  const direction = (sortOrder === 'desc' ? -1 : 1) * (opposite ? -1 : 1);
  return { sortBy, direction, sort: { [field]: direction, _id: direction } }; // _id breaks ties so pages never overlap
}

/**
 * One page of employees in order of their department's name (then their own; no department last),
 * `direction` 1 or -1.
 * Department names live on the departments, so the matching employees' ids are ordered here and
 * only the page's records are fetched.
 */
async function sortByDepartment(filter, { direction, skip, limit, select }) {
  const [departments, matching] = await Promise.all([
    Department.find({}, { name: 1 }).lean(),
    Employee.find(filter, { departmentId: 1, name: 1 }).lean(),
  ]);
  const nameOf = new Map(departments.map((d) => [String(d._id), d.name]));
  const compare = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
  // Anyone without a department comes last, whichever way.
  const deptName = (e) => nameOf.get(String(e.departmentId)) ?? null;
  const ordered = matching.sort(
    (a, b) =>
      (deptName(a) === null) - (deptName(b) === null) ||
      direction * compare(deptName(a) ?? '', deptName(b) ?? '') ||
      compare(a.name ?? '', b.name ?? '') ||
      direction * String(a._id).localeCompare(String(b._id))
  );
  const ids = ordered.slice(skip, skip + limit).map((e) => e._id);
  const find = Employee.find({ _id: { $in: ids } });
  if (select) find.select(select);
  const page = await find;
  const byId = new Map(page.map((e) => [String(e._id), e]));
  return { data: ids.map((id) => byId.get(String(id))).filter(Boolean), total: matching.length };
}

/**
 * One page of employees by hire date, `direction` 1 or -1, with anyone whose hire date isn't set yet
 * last either way.
 */
async function sortByHireDate(filter, { direction, skip, limit, select }) {
  const matching = await Employee.find(filter, { dateHired: 1 }).lean();
  const ordered = matching.sort(
    (a, b) =>
      !a.dateHired - !b.dateHired ||
      direction * (a.dateHired ?? '').localeCompare(b.dateHired ?? '') ||
      direction * String(a._id).localeCompare(String(b._id))
  );
  const ids = ordered.slice(skip, skip + limit).map((e) => e._id);
  const find = Employee.find({ _id: { $in: ids } });
  if (select) find.select(select);
  const page = await find;
  const byId = new Map(page.map((e) => [String(e._id), e]));
  return { data: ids.map((id) => byId.get(String(id))).filter(Boolean), total: matching.length };
}

/** Months on probation before an employee is Regular (the frontend's PROBATION_MONTHS). */
const PROBATION_MONTHS = 6;

/** 'YYYY-MM-DD' of the last hire date that makes someone Regular by `today` (hired at least PROBATION_MONTHS ago). */
function regularIfHiredBy(today) {
  const d = new Date(today.getFullYear(), today.getMonth() - PROBATION_MONTHS, today.getDate());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * One page of employees by employment — the Employees list's Employment column — `direction` 1 or
 * -1. Ascending: Probationary, then Regular, then Ended (their status ends employment: Resigned, say),
 * each with the most recently hired first; descending, the other way round. Anyone with no hire date
 * yet (and not Ended) comes last either way.
 */
async function sortByEmployment(filter, { direction, skip, limit, select }, today = new Date()) {
  const [ending, matching] = await Promise.all([
    Status.find({ endsEmployment: true }, { name: 1 }).lean(),
    Employee.find(filter, { dateHired: 1, status: 1 }).lean(),
  ]);
  const ended = new Set(ending.map((s) => s.name));
  const regularBy = regularIfHiredBy(today);
  // 0 Probationary · 1 Regular · 2 Ended · 3 not hired yet
  const rank = (e) => (ended.has(e.status) ? 2 : !e.dateHired ? 3 : e.dateHired <= regularBy ? 1 : 0);
  const ordered = matching.sort(
    (a, b) =>
      (rank(a) === 3) - (rank(b) === 3) ||
      direction * (rank(a) - rank(b)) ||
      direction * (b.dateHired ?? '').localeCompare(a.dateHired ?? '') ||
      direction * String(a._id).localeCompare(String(b._id))
  );
  const ids = ordered.slice(skip, skip + limit).map((e) => e._id);
  const find = Employee.find({ _id: { $in: ids } });
  if (select) find.select(select);
  const page = await find;
  const byId = new Map(page.map((e) => [String(e._id), e]));
  return { data: ids.map((id) => byId.get(String(id))).filter(Boolean), total: matching.length };
}

/**
 * One page of employees by license, `direction` 1 or -1. Ascending: those whose position needs a
 * license but who have no number yet first, then those with one (by number), then those whose
 * position needs none; descending, the other way round. Then by name.
 */
async function sortByLicense(filter, { direction, skip, limit, select }) {
  const [licensed, matching] = await Promise.all([
    Position.find({ requiresLicense: true }, { name: 1 }).lean(),
    Employee.find(filter, { position: 1, licenseNumber: 1, name: 1 }).lean(),
  ]);
  const needsLicense = new Set(licensed.map((p) => p.name));
  const rank = (e) => (!needsLicense.has(e.position) ? 2 : e.licenseNumber ? 1 : 0);
  const compare = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
  const ordered = matching.sort(
    (a, b) =>
      direction * (rank(a) - rank(b)) ||
      direction * compare(a.licenseNumber ?? '', b.licenseNumber ?? '') ||
      compare(a.name ?? '', b.name ?? '') ||
      direction * String(a._id).localeCompare(String(b._id))
  );
  const ids = ordered.slice(skip, skip + limit).map((e) => e._id);
  const find = Employee.find({ _id: { $in: ids } });
  if (select) find.select(select);
  const page = await find;
  const byId = new Map(page.map((e) => [String(e._id), e]));
  return { data: ids.map((id) => byId.get(String(id))).filter(Boolean), total: matching.length };
}

/**
 * GET /employees — paginated, searched, filtered and sorted entirely in MongoDB. `fullRecords`
 * is false for roles without Employees "view": they get DIRECTORY_FIELDS only.
 */
export async function listEmployees(query, scope, { fullRecords = true } = {}) {
  const { page, limit, skip } = parsePagination(query);
  const { sortBy, direction, sort } = parseSort(query);
  const base = await buildFilter(query, scope, { fullRecords });
  const quick = parseQuickFilters(query, fullRecords);
  const wantsSummary = queryText(query, 'summary', 1) === '1' && fullRecords;
  const conditions = quick.employment || quick.license || wantsSummary ? await quickConditions() : null;
  const narrowed = [
    quick.employment && conditions.employment[quick.employment],
    quick.license && conditions.license[quick.license],
  ].filter(Boolean);
  const filter = narrowed.length ? { $and: [...(base.$and ?? []), ...narrowed] } : base;

  // ?summary=1: how many of the list as searched and filtered (before a quick filter) each quick
  // filter would show — the list's count chips.
  const summary = wantsSummary ? await summarize(base, conditions) : undefined;

  // License numbers are only for roles that may view employees - their order would give them away.
  if (sortBy === 'license' && !fullRecords) throw badRequest('Sorting by license needs the Employees view privilege.');
  const sorters = { department: sortByDepartment, license: sortByLicense, employment: sortByEmployment, dateHired: sortByHireDate };
  if (sorters[sortBy]) {
    const sorter = sorters[sortBy];
    const { data, total } = await sorter(filter, { direction, skip, limit, select: fullRecords ? null : DIRECTORY_FIELDS });
    return { data, pagination: buildPagination({ page, limit, total }), ...(summary && { summary }) };
  }

  const find = Employee.find(filter).collation(COLLATION).sort(sort).skip(skip).limit(limit);
  if (!fullRecords) find.select(DIRECTORY_FIELDS);
  const [data, total] = await Promise.all([
    find,
    Employee.countDocuments(filter),
  ]);
  return { data, pagination: buildPagination({ page, limit, total }), ...(summary && { summary }) };
}

/** { employment: { probationary, regular, ended }, license: { missing, expiring, expired } } counts within `base`. */
async function summarize(base, conditions) {
  const count = (condition) => Employee.countDocuments({ $and: [...(base.$and ?? []), condition] });
  const groups = await Promise.all(
    Object.entries(conditions).map(async ([group, byValue]) => {
      const entries = await Promise.all(Object.entries(byValue).map(async ([value, condition]) => [value, await count(condition)]));
      return [group, Object.fromEntries(entries)];
    })
  );
  return Object.fromEntries(groups);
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
  await Schedule.updateMany(
    { $or: [{ employeeIds: employee._id }, { signatoryIds: employee._id }] },
    { $pull: { ...pull.$pull, employeeLines: { employeeId: String(employee._id) } } }
  );
  await Preset.updateMany({ $or: [{ employeeIds: employee._id }, { signatoryIds: employee._id }] }, pull);
  await Shift.deleteMany({ employeeId: employee._id });
  await AttendanceLog.deleteMany({ employeeId: employee._id });
  await employee.deleteOne();
  await deleteFiles(employeeFileIds(employee));
}
