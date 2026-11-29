import { COMPLIANCE_DOC_KEYS, SEX_OPTIONS, NAME_SUFFIXES, fullName, normalizeNameSuffix } from '../lib/domain.js';
import { Checker } from '../lib/validation.js';
import { Department, Employee, Position, ShiftCode, Status } from '../models/index.js';
import { existingIds, isTaken } from '../services/common.js';
import { existingFileIds } from '../services/fileService.js';

/**
 * Validates and cleans an employee body (create or update). Returns only known fields, each
 * coerced to its type; field messages match the employee form's own (EmployeeForm.jsx), so a
 * rejection reads the same as the instant client-side check.
 *
 * `name` is always rebuilt from the name parts — the client's copy is not trusted.
 */

const textEntry = (check, field, entry, keys) => {
  const item = check.object(entry, field);
  return Object.fromEntries(keys.map((key) => [key, check.string(item[key], `${field}.${key}`, { max: 1000 })]));
};

function readFile(check, value, field, fileIds) {
  if (value === undefined || value === null || value === '') return null;
  const item = check.object(value, field);
  const fileId = check.id(item.fileId, field, { required: true, requiredMessage: 'Upload the file before saving.' });
  if (fileId) fileIds.push([field, fileId]);
  return {
    fileId,
    name: check.string(item.name, `${field}.name`, { required: true, max: 255 }),
    size: check.number(item.size, `${field}.size`, { required: true, min: 0, max: 1e9, integer: true }),
    type: check.string(item.type, `${field}.type`, { max: 120 }),
  };
}

/**
 * A Philippine mobile number in any common form ('0917 123 4567', '+63 917-123-4567',
 * '639171234567', '917 123 4567') as 11 digits '09171234567', or null if it isn't one.
 */
export function normalizeMobileNumber(value) {
  const digits = value.replace(/[\s\-().]/g, '');
  let local = digits;
  if (digits.startsWith('+63')) local = `0${digits.slice(3)}`;
  else if (digits.startsWith('63') && digits.length === 12) local = `0${digits.slice(2)}`;
  else if (digits.startsWith('9') && digits.length === 10) local = `0${digits}`; // without the leading 0
  return /^09\d{9}$/.test(local) ? local : null;
}

/**
 * fields.shiftRanges: which time ranges of their shift codes the employee works. Sent: times of codes
 * they don't have are dropped, the rest must be ranges of those codes, and every code that has ranges
 * needs at least one. Not sent: the current ones, kept to their codes, plus every range of a code
 * that's new to them.
 */
async function readShiftRanges(check, body, current, fields) {
  const codeIds = fields.shiftCodeIds.map(String);
  const codes = await ShiftCode.find({ _id: { $in: fields.shiftCodeIds } }, { code: 1, ranges: 1 }).lean();
  const rangesOf = new Map(codes.map((c) => [String(c._id), new Set((c.ranges ?? []).map((r) => r.id))]));

  if (body.shiftRanges === undefined) {
    const kept = (current?.shiftRanges ?? []).filter((r) => codeIds.includes(String(r.shiftCodeId)));
    const covered = new Set(kept.map((r) => String(r.shiftCodeId)));
    const added = codes
      .filter((c) => !covered.has(String(c._id)))
      .flatMap((c) => (c.ranges ?? []).map((r) => ({ shiftCodeId: c._id, rangeId: r.id })));
    fields.shiftRanges = [...kept, ...added];
    return;
  }

  const seen = new Set();
  fields.shiftRanges = check.array(body.shiftRanges, 'shiftRanges', { max: 500 }).flatMap((raw, i) => {
    const item = check.object(raw, `shiftRanges.${i}`);
    const shiftCodeId = check.id(item.shiftCodeId, `shiftRanges.${i}.shiftCodeId`, { required: true });
    const rangeId = check.string(item.rangeId, `shiftRanges.${i}.rangeId`, { required: true, max: 60 });
    const key = `${shiftCodeId}|${rangeId}`;
    if (!shiftCodeId || !rangeId || seen.has(key) || !rangesOf.has(String(shiftCodeId))) return [];
    seen.add(key);
    if (!rangesOf.get(String(shiftCodeId)).has(rangeId)) {
      check.error('shiftRanges', 'Some of those times no longer exist.');
      return [];
    }
    return [{ shiftCodeId, rangeId }];
  });
  for (const code of codes) {
    if ((code.ranges ?? []).length > 0 && !fields.shiftRanges.some((r) => String(r.shiftCodeId) === String(code._id))) {
      check.error('shiftRanges', `Pick at least one time for ${code.code}.`);
    }
  }
}

/**
 * fields.salaryOverride: the employee's own pay instead of their position's salary classification —
 * { amount (monthly), dailyRate, reason } — or null to follow the classification. Needs a monthly
 * salary or a daily rate (either; 0 = not set). Not sent: the current one is kept. Every message
 * is on the one `salaryOverride` field, where the form shows them.
 */
function readSalaryOverride(check, value, current) {
  if (value === undefined) {
    const kept = current?.salaryOverride;
    return kept ? { amount: kept.amount ?? 0, dailyRate: kept.dailyRate ?? 0, reason: kept.reason ?? '' } : null;
  }
  if (value === null || value === '') return null;
  const item = check.object(value, 'salaryOverride');
  const amount = check.number(item.amount, 'salaryOverride', { min: 0, max: 100_000_000, fallback: 0, message: 'Enter a monthly salary from ₱0 to ₱100,000,000' });
  const dailyRate = check.number(item.dailyRate, 'salaryOverride', { min: 0, max: 10_000_000, fallback: 0, message: 'Enter a daily rate from ₱0 to ₱10,000,000' });
  const reason = check.string(item.reason, 'salaryOverride', { max: 200 });
  const blank = (v) => v === undefined || v === null || v === '' || Number(v) === 0;
  if (blank(item.amount) && blank(item.dailyRate)) check.error('salaryOverride', 'Enter a monthly salary or a daily rate');
  return { amount, dailyRate, reason };
}

export async function validateEmployee(body, current) {
  const check = new Checker();
  const fileRefs = [];

  const firstName = check.string(body.firstName, 'firstName', { required: true, max: 80, requiredMessage: 'Enter a first name' });
  const middleName = check.string(body.middleName, 'middleName', { max: 80 });
  // Optional; "jr" or "JR." is taken as "Jr.", "iii" as "III".
  const nameSuffix = normalizeNameSuffix(check.string(body.nameSuffix, 'nameSuffix', { max: 10 }));
  if (nameSuffix === null) check.error('nameSuffix', `Use one of ${NAME_SUFFIXES.join(', ')}, or leave it blank.`);
  const lastName = check.string(body.lastName, 'lastName', { required: true, max: 80, requiredMessage: 'Enter a last name' });
  let idNo = check.string(body.idNo, 'idNo', { required: true, max: 40, requiredMessage: 'Enter an ID number' });
  // ID numbers are whole numbers from 1 ("7", never "007" - the biometric devices' User IDs are the
  // same numbers). One kept from before, in another style, stays accepted until it's changed.
  if (idNo && idNo !== current?.idNo) {
    if (!/^\d{1,9}$/.test(idNo) || Number(idNo) < 1) check.error('idNo', 'Use a whole number from 1, e.g. 15');
    else idNo = String(Number(idNo));
  }
  const status = check.string(body.status, 'status', { max: 60 });
  const position = check.string(body.position, 'position', { max: 100 });
  const dateOfBirth = check.date(body.dateOfBirth, 'dateOfBirth', { notFuture: true, futureMessage: "Date of birth can't be in the future" });
  const dateHired = check.date(body.dateHired, 'dateHired');

  const fields = {
    idNo,
    firstName,
    middleName,
    lastName,
    nameSuffix: nameSuffix ?? '',
    name: fullName(firstName, middleName, lastName, nameSuffix ?? ''),
    departmentId: check.id(body.departmentId, 'departmentId'),
    previousDepartmentId: check.id(body.previousDepartmentId, 'previousDepartmentId'),
    position,
    sex: check.oneOf(body.sex ?? '', 'sex', SEX_OPTIONS, { fallback: '', message: 'Choose Male or Female.' }),
    dateOfBirth,
    address: check.string(body.address, 'address', { max: 300 }),
    remarks: check.string(body.remarks, 'remarks', { max: 2000 }),
    email: check.string(body.email, 'email', { max: 200 }).toLowerCase(),
    mobileNumber: check.string(body.mobileNumber, 'mobileNumber', { max: 30 }),
    dateHired,
    status,
    // May be left blank while it's still being found out; a first status's is the hire date, which
    // may still be ahead.
    statusDate: check.date(body.statusDate, 'statusDate', { notFuture: Boolean(status) && body.statusDate !== body.dateHired }),
    licenseNumber: check.string(body.licenseNumber, 'licenseNumber', { max: 60 }),
    licenseValidUntil: check.date(body.licenseValidUntil, 'licenseValidUntil'),
    leaveCredits: check.number(body.leaveCredits, 'leaveCredits', { min: -1000, max: 1000, fallback: 0 }),
    statusHistory: check
      .array(body.statusHistory, 'statusHistory')
      .map((e, i) => textEntry(check, `statusHistory.${i}`, e, ['id', 'date', 'fromStatus', 'fromDate', 'toStatus', 'remarks', 'message'])),
    positionHistory: check
      .array(body.positionHistory, 'positionHistory')
      .map((e, i) =>
        textEntry(check, `positionHistory.${i}`, e, ['id', 'date', 'fromPosition', 'toPosition', 'fromDepartment', 'toDepartment', 'remarks', 'message'])
      ),
    licenseHistory: check
      .array(body.licenseHistory, 'licenseHistory')
      .map((e, i) =>
        textEntry(check, `licenseHistory.${i}`, e, ['id', 'date', 'fromValidUntil', 'toValidUntil', 'licenseNumber', 'remarks'])
      ),
    leaveCreditHistory: check.array(body.leaveCreditHistory, 'leaveCreditHistory').map((e, i) => {
      const item = check.object(e, `leaveCreditHistory.${i}`);
      return {
        id: check.string(item.id, `leaveCreditHistory.${i}.id`, { max: 100 }),
        date: check.string(item.date, `leaveCreditHistory.${i}.date`, { max: 20 }),
        delta: check.number(item.delta, `leaveCreditHistory.${i}.delta`, { required: true, min: -1000, max: 1000 }),
        description: check.string(item.description, `leaveCreditHistory.${i}.description`, { max: 1000 }),
      };
    }),
    idPicture: readFile(check, body.idPicture, 'idPicture', fileRefs),
    complianceDocs: Object.fromEntries(
      COMPLIANCE_DOC_KEYS.map((key) => [key, readFile(check, check.object(body.complianceDocs, 'complianceDocs')[key], `complianceDocs.${key}`, fileRefs)])
    ),
    otherAttachments: check.array(body.otherAttachments, 'otherAttachments', { max: 50 }).map((a, i) => {
      const item = check.object(a, `otherAttachments.${i}`);
      return {
        id: check.string(item.id, `otherAttachments.${i}.id`, { max: 100 }),
        label: check.string(item.label, `otherAttachments.${i}.label`, { max: 200 }),
        file: readFile(check, item.file, `otherAttachments.${i}.file`, fileRefs),
      };
    }),
    salaryOverride: readSalaryOverride(check, body.salaryOverride, current),
  };

  if (fields.idPicture && !fields.idPicture.type.startsWith('image/')) check.error('idPicture', 'The ID picture must be an image.');
  if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) check.error('email', 'Enter a valid email address');
  if (fields.mobileNumber) {
    const mobile = normalizeMobileNumber(fields.mobileNumber);
    if (mobile) fields.mobileNumber = mobile;
    else check.error('mobileNumber', 'Enter a mobile number like 0917 123 4567');
  }
  if (dateHired && dateOfBirth && dateHired < dateOfBirth) check.error('dateHired', "Can't be hired before they were born");
  if (fields.statusDate && dateHired && fields.statusDate < dateHired) check.error('dateHired', "Can't be after their status took effect");
  check.done('Unable to save employee.');

  // Rules that need the database.
  if (await isTaken(Employee, 'idNo', idNo, { excludeId: current?._id })) check.error('idNo', 'ID number already in use');

  const statusDoc = status ? await Status.findOne({ name: status }).lean() : null;
  if (status && !statusDoc) check.error('status', 'That status no longer exists.');
  // A department is required only by a status set to need one (Status tab: "Assignable with a
  // position and department"); for any other status — or none yet — it's optional, though one may
  // still be given.
  const needsDepartment = statusDoc ? statusDoc.assignablePositionDepartment !== false : false;

  if (fields.departmentId) {
    if (!(await Department.exists({ _id: fields.departmentId }))) check.error('departmentId', 'That department no longer exists');
  } else if (needsDepartment) {
    check.error('departmentId', 'Choose a department');
  }
  if (fields.previousDepartmentId && !(await Department.exists({ _id: fields.previousDepartmentId }))) fields.previousDepartmentId = null;

  const positionDoc = position ? await Position.findOne({ name: position }).lean() : null;
  if (position && !positionDoc) check.error('position', 'That position no longer exists.');
  // A licensed position's license number and validity are optional (they can be filled in later).

  // The shift codes this employee can be given; not sent = unchanged (none for a new employee).
  // Other departments to schedule them in (not their own, which always counts); not sent = unchanged.
  fields.scheduleDepartmentIds =
    body.scheduleDepartmentIds === undefined
      ? (current?.scheduleDepartmentIds ?? []).map(String)
      : [...new Set(check.ids(body.scheduleDepartmentIds, 'scheduleDepartmentIds'))];
  fields.scheduleDepartmentIds = fields.scheduleDepartmentIds.filter((id) => id !== String(fields.departmentId ?? ''));
  if (fields.scheduleDepartmentIds.length > 0) {
    const known = await existingIds(Department, fields.scheduleDepartmentIds);
    if (known.size !== fields.scheduleDepartmentIds.length) check.error('scheduleDepartmentIds', 'Some of those departments no longer exist.');
  }

  if (body.shiftCodeIds === undefined) {
    fields.shiftCodeIds = current?.shiftCodeIds ?? [];
  } else {
    fields.shiftCodeIds = [...new Set(check.ids(body.shiftCodeIds, 'shiftCodeIds'))];
    const known = await existingIds(ShiftCode, fields.shiftCodeIds);
    if (known.size !== fields.shiftCodeIds.length) check.error('shiftCodeIds', 'Some of those shift codes no longer exist.');
  }
  await readShiftRanges(check, body, current, fields);

  // Attachments must be files that were actually uploaded (POST /api/files).
  const stored = await existingFileIds(fileRefs.map(([, id]) => id));
  for (const [field, id] of fileRefs) if (!stored.has(id)) check.error(field, 'That file is no longer available — attach it again.');

  check.done('Unable to save employee.');
  return fields;
}
