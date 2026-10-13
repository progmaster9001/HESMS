import { HttpError, badRequest } from '../lib/httpErrors.js';
import { cellOf, dateOf, keyOf, readSheet, templateOf, textOf } from '../lib/spreadsheet.js';
import { Department, Doctor, Employee, Position, Status } from '../models/index.js';
import { validateEmployee } from '../validators/employeeValidator.js';
import { createDoctor, doctorErrors } from './doctorService.js';
import { createEmployee } from './employeeService.js';

/**
 * Importing employees and doctors from an Excel file (Employees and Doctors Directory pages,
 * "Import"). The same file is sent twice: first to check it (nothing saved - every row comes back
 * ready, already there, or with what's wrong), then to import it, when the ready rows are saved
 * one by one through the same rules as the forms (validateEmployee / the directory's own checks).
 *
 *   - Employees: ID No., First Name, Middle Name, Last Name, Sex, Date of Birth, Date Hired, Status,
 *     Department, Position, License No., License Valid Until (the last two optional).
 *     A row whose ID No. is already someone's is skipped and listed, never changed. Its department
 *     must exist (matched by name, ignoring capitals) and be one the user may add employees to; a
 *     position must exist and belong to that department (or its main one), as on the form.
 *   - Doctors: Last Name, First Name, Specialty required; Middle Initial, Title, Subspecialty,
 *     Email, Phone, Affiliation (blank = Active), Remarks optional. A doctor already in the
 *     directory under the same first and last name is skipped and listed. IDs are given as usual.
 *
 * Rows with problems never stop the others. Each result row: { row (the sheet's), id, name,
 * detail, status: 'ready' | 'exists' | 'error' | 'imported', messages }.
 */

const MAX_ROWS = 2000;

/** The employees' columns: heading, other headings taken for it (as keys), template width and help. */
export const EMPLOYEE_COLUMNS = [
  { field: 'idNo', heading: 'ID No.', also: ['id', 'idnumber', 'employeeid', 'employeeno', 'employeenumber', 'userid'], width: 10, required: true,
    note: 'Required. A whole number from 1 that nobody else has - the same number as on the biometric device (15, not 015 or E-015).' },
  { field: 'firstName', heading: 'First Name', also: ['givenname'], width: 18, required: true, note: 'Required.' },
  { field: 'middleName', heading: 'Middle Name', also: [], width: 16, note: 'Optional.' },
  { field: 'lastName', heading: 'Last Name', also: ['surname', 'familyname'], width: 18, required: true, note: 'Required.' },
  { field: 'sex', heading: 'Sex', also: ['gender'], width: 9, note: 'Optional. Male or Female (M or F).' },
  { field: 'dateOfBirth', heading: 'Date of Birth', also: ['birthdate', 'birthday', 'dob'], width: 14, date: true,
    note: 'Optional. Month/day/year, e.g. 10/27/1979 (or a date cell).' },
  { field: 'dateHired', heading: 'Date Hired', also: ['dateemployed', 'employmentdate', 'hiredate', 'dateofhire', 'hired'], width: 14, date: true,
    note: 'Optional. When they were employed: month/day/year, e.g. 06/01/2015 (or a date cell).' },
  { field: 'status', heading: 'Status', also: ['employmentstatus', 'employeestatus'], width: 16, required: true,
    note: "Required. The name as on the Status page (capitals don't matter), e.g. Active. It takes effect on the Date Hired." },
  { field: 'department', heading: 'Department', also: ['dept'], width: 24, required: true,
    note: "Required (except for a status like Trainee that isn't placed in a department). The name as on the Departments page (capitals don't matter); a sub-department by its own name, e.g. ICU." },
  { field: 'position', heading: 'Position', also: ['designation', 'jobtitle'], width: 22,
    note: "Optional. The name as on the Positions page (capitals don't matter), and one of the department's own (or its main department's)." },
  { field: 'licenseNumber', heading: 'License No.', also: ['licensenumber', 'prclicense', 'prclicenseno', 'prcno', 'prcnumber', 'license'], width: 14, text: true,
    note: 'Optional. For a licensed position (e.g. a nurse): the PRC license number.' },
  { field: 'licenseValidUntil', heading: 'License Valid Until', also: ['licensevalidity', 'licenseexpiry', 'licenseexpiration', 'validuntil'], width: 18, date: true,
    note: 'Optional. Until when the license is valid, month/day/year, e.g. 10/27/2027.' },
];

export const DOCTOR_COLUMNS = [
  { field: 'lastName', heading: 'Last Name', also: ['surname', 'familyname'], width: 18, required: true, note: 'Required.' },
  { field: 'firstName', heading: 'First Name', also: ['givenname'], width: 18, required: true, note: 'Required.' },
  { field: 'middleInitial', heading: 'Middle Initial', also: ['mi', 'middlename'], width: 13, note: 'Optional.' },
  { field: 'title', heading: 'Title', also: ['suffix'], width: 10, note: 'Optional, e.g. MD, FPCP.' },
  { field: 'specialty', heading: 'Specialty', also: ['department', 'specialization'], width: 22, required: true, note: 'Required, e.g. Internal Medicine.' },
  { field: 'subspecialty', heading: 'Subspecialty', also: [], width: 22, note: 'Optional.' },
  { field: 'email', heading: 'Email', also: ['emailaddress'], width: 26, note: 'Optional.' },
  { field: 'phone', heading: 'Phone', also: ['mobile', 'mobilenumber', 'contactnumber', 'contact'], width: 16, text: true,
    note: 'Optional. Kept as typed - the column is text, so a leading 0 stays.' },
  { field: 'affiliation', heading: 'Affiliation', also: ['status'], width: 13, note: 'Optional. Active, Pending or Inactive; blank means Active.' },
  { field: 'remarks', heading: 'Remarks', also: ['notes'], width: 30, note: 'Optional.' },
];

const keysOf = (column) => [keyOf(column.heading), ...column.also];

/** The sheet's rows, each as { row, value(field) }; 400 when a required column's heading is missing. */
async function sheetRows(file, columns) {
  if (!file?.buffer?.length) throw badRequest('Choose an Excel file (.xlsx) to import.');
  const { columns: present, rows } = await readSheet(file.buffer);
  const missing = columns.filter((c) => c.required && !keysOf(c).some((key) => present.has(key)));
  if (missing.length > 0) {
    throw badRequest(
      `The first row needs the column headings ${columns.filter((c) => c.required).map((c) => c.heading).join(', ')} ` +
        `(missing: ${missing.map((c) => c.heading).join(', ')}). Download the template to start from.`
    );
  }
  if (rows.length === 0) throw badRequest('There are no rows under the headings.');
  if (rows.length > MAX_ROWS) throw badRequest(`At most ${MAX_ROWS} rows at a time - split the file.`);
  const byField = Object.fromEntries(columns.map((c) => [c.field, keysOf(c)]));
  return rows.map(({ row, cells }) => ({ row, value: (field) => cellOf(cells, byField[field]) }));
}

/** A validation error's messages, named by column ("Date of Birth: can't be in the future"). */
function messagesOf(error, labels) {
  if (!(error instanceof HttpError)) throw error;
  const fields = Object.entries(error.fields ?? {});
  if (fields.length === 0) return [error.message];
  return fields.map(([field, message]) => (labels[field] ? `${labels[field]}: ${message}` : message));
}

const counts = (rows) => ({
  ready: rows.filter((r) => r.status === 'ready').length,
  imported: rows.filter((r) => r.status === 'imported').length,
  exists: rows.filter((r) => r.status === 'exists').length,
  error: rows.filter((r) => r.status === 'error').length,
  total: rows.length,
});

/* ---------- employees ---------- */

const SEX = { m: 'Male', male: 'Male', f: 'Female', female: 'Female' };
const EMPLOYEE_LABELS = {
  idNo: 'ID No.',
  firstName: 'First Name',
  middleName: 'Middle Name',
  lastName: 'Last Name',
  sex: 'Sex',
  dateOfBirth: 'Date of Birth',
  dateHired: 'Date Hired',
  status: 'Status',
  statusDate: 'Date Hired',
  departmentId: 'Department',
  position: 'Position',
  licenseNumber: 'License No.',
  licenseValidUntil: 'License Valid Until',
};

/**
 * POST /employees/import-sheet/check (`commit` false) and /employees/import-sheet (true).
 * `scope`: the departments the user may add employees to (null = all).
 */
export async function importEmployees(file, scope, { commit }) {
  const sheet = await sheetRows(file, EMPLOYEE_COLUMNS);
  const departments = await Department.find({}, { name: 1, parentId: 1 }).lean();
  const departmentsNamed = new Map();
  for (const d of departments) {
    const key = d.name.trim().toLowerCase();
    departmentsNamed.set(key, [...(departmentsNamed.get(key) ?? []), d]);
  }
  const departmentById = new Map(departments.map((d) => [String(d._id), d]));
  // Position names are unique, capitals aside.
  const positionsNamed = new Map(
    (await Position.find({}, { name: 1, departmentId: 1, requiresLicense: 1 }).lean()).map((p) => [p.name.trim().toLowerCase(), p])
  );
  // Status names, capitals aside; each says whether its holders need a department and position.
  const statusesNamed = new Map(
    (await Status.find({}, { name: 1, assignablePositionDepartment: 1 }).lean()).map((s) => [s.name.trim().toLowerCase(), s])
  );
  const taken = new Map(
    (await Employee.find({}, { idNo: 1, name: 1 }).lean()).map((e) => [String(e.idNo), e.name])
  );
  const firstRowOf = new Map(); // ID No. → the row it first appeared on in this file

  const results = [];
  for (const { row, value } of sheet) {
    const messages = [];
    const idNo = textOf(value('idNo')).replace(/\.0+$/, '');
    const body = {
      idNo,
      firstName: textOf(value('firstName')),
      middleName: textOf(value('middleName')),
      lastName: textOf(value('lastName')),
      sex: '',
      dateOfBirth: '',
      dateHired: '',
      status: '',
      statusDate: '',
      departmentId: null,
      position: '',
      licenseNumber: textOf(value('licenseNumber')),
      licenseValidUntil: '',
    };
    const name = [body.firstName, body.middleName, body.lastName].filter(Boolean).join(' ');
    const departmentName = textOf(value('department'));
    const result = { row, id: idNo, name, detail: departmentName, status: 'ready', messages };
    results.push(result);

    const sex = textOf(value('sex'));
    if (sex) {
      body.sex = SEX[sex.toLowerCase()] ?? '';
      if (!body.sex) messages.push('Sex: write Male or Female (or M / F)');
    }
    const birth = dateOf(value('dateOfBirth'));
    if (birth.error) messages.push(`Date of Birth: ${birth.error}`);
    else body.dateOfBirth = birth.value;
    const hired = dateOf(value('dateHired'));
    if (hired.error) messages.push(`Date Hired: ${hired.error}`);
    else body.dateHired = hired.value;

    // The status, effective on the hire date - as the form does for someone new.
    const statusName = textOf(value('status'));
    const status = statusName ? statusesNamed.get(statusName.toLowerCase()) : null;
    if (!statusName) messages.push('Status: Choose a status');
    else if (!status) messages.push(`Status: no status is named "${statusName}"`);
    else {
      body.status = status.name;
      body.statusDate = body.dateHired;
    }
    // A status like Trainee isn't placed anywhere yet: no department needed.
    const needsDepartment = status ? status.assignablePositionDepartment !== false : true;

    if (departmentName) {
      const matches = departmentsNamed.get(departmentName.toLowerCase()) ?? [];
      if (matches.length === 0) messages.push(`Department: no department is named "${departmentName}"`);
      else if (matches.length > 1) messages.push(`Department: more than one department is named "${departmentName}"`);
      else if (scope && !scope.has(String(matches[0]._id))) messages.push(`Department: ${departmentName} isn't one of your departments`);
      else body.departmentId = String(matches[0]._id);
    } else if (needsDepartment) {
      messages.push('Department: Choose a department');
    }

    // The position: an existing one, belonging to the employee's department or its main
    // department (the form offers only those). Its license number and validity are optional.
    const positionName = textOf(value('position'));
    const validUntil = dateOf(value('licenseValidUntil'));
    if (validUntil.error) messages.push(`License Valid Until: ${validUntil.error}`);
    else body.licenseValidUntil = validUntil.value;
    if (positionName) {
      const position = positionsNamed.get(positionName.toLowerCase());
      if (!position) {
        messages.push(`Position: no position is named "${positionName}"`);
      } else {
        body.position = position.name;
        const department = departmentById.get(body.departmentId ?? '');
        const allowed = department ? [String(department._id), String(department.parentId ?? '')] : [];
        if (department && !allowed.includes(String(position.departmentId))) {
          const owner = departmentById.get(String(position.departmentId))?.name ?? 'another department';
          messages.push(`Position: ${position.name} belongs to ${owner}, not ${department.name}`);
        }
      }
    }

    // The ID No. as it will be saved (15 for "015"), to compare with the ones already used.
    const savedId = /^\d{1,9}$/.test(idNo) ? String(Number(idNo)) : idNo;
    if (savedId && taken.has(savedId)) {
      result.status = 'exists';
      result.messages = [`ID No. ${savedId} is already ${taken.get(savedId)}`];
      continue;
    }
    if (savedId && firstRowOf.has(savedId)) messages.push(`ID No.: the same as row ${firstRowOf.get(savedId)}`);
    else if (savedId) firstRowOf.set(savedId, row);

    try {
      await validateEmployee({ ...body, departmentId: body.departmentId ?? undefined }, null);
    } catch (error) {
      // A column already checked above, in plain words, isn't repeated in the validator's (which
      // stops before its database checks - department, position, license - on other errors).
      const said = new Set(messages.map((m) => m.split(':')[0]));
      for (const message of messagesOf(error, EMPLOYEE_LABELS)) {
        if (!said.has(message.split(':')[0]) && !message.startsWith('Department:')) messages.push(message);
      }
    }
    if (messages.length > 0) result.status = 'error';

    if (commit && result.status === 'ready') {
      try {
        await createEmployee(body, scope);
        result.status = 'imported';
      } catch (error) {
        result.status = 'error';
        result.messages = messagesOf(error, EMPLOYEE_LABELS);
      }
    }
  }
  return { rows: results, counts: counts(results) };
}

/* ---------- doctors ---------- */

const AFFILIATION = { active: 'active', pending: 'pending', inactive: 'inactive' };
const DOCTOR_LABELS = Object.fromEntries(DOCTOR_COLUMNS.map((c) => [c.field, c.heading]));
const personKey = (first, last) => `${first.trim().toLowerCase()}|${last.trim().toLowerCase()}`;

/** POST /doctors/import-sheet/check (`commit` false) and /doctors/import-sheet (true). */
export async function importDoctors(file, { commit }) {
  const sheet = await sheetRows(file, DOCTOR_COLUMNS);
  const listed = new Map(
    (await Doctor.find({}, { firstName: 1, lastName: 1 }).lean()).map((d) => [personKey(d.firstName ?? '', d.lastName ?? ''), d._id])
  );
  const firstRowOf = new Map();

  const results = [];
  for (const { row, value } of sheet) {
    const body = Object.fromEntries(DOCTOR_COLUMNS.map((c) => [c.field, textOf(value(c.field)) || null]));
    const messages = [];
    const affiliation = body.affiliation;
    body.affiliation = affiliation ? AFFILIATION[affiliation.toLowerCase()] ?? null : 'active';
    if (affiliation && !body.affiliation) messages.push('Affiliation: write Active, Pending or Inactive (or leave it blank)');

    const name = [body.firstName, body.middleInitial, body.lastName].filter(Boolean).join(' ');
    const result = { row, id: '', name, detail: body.specialty ?? '', status: 'ready', messages };
    results.push(result);

    const key = body.firstName && body.lastName ? personKey(body.firstName, body.lastName) : null;
    if (key && listed.has(key)) {
      result.status = 'exists';
      result.messages = [`Already in the directory as ${listed.get(key)}`];
      continue;
    }
    if (key && firstRowOf.has(key)) messages.push(`The same doctor as row ${firstRowOf.get(key)}`);
    else if (key) firstRowOf.set(key, row);

    for (const [field, message] of Object.entries(doctorErrors(body))) {
      if (field === 'affiliation' && affiliation) continue; // said above, in its own words
      messages.push(`${DOCTOR_LABELS[field] ?? field}: ${message}`);
    }
    if (messages.length > 0) result.status = 'error';

    if (commit && result.status === 'ready') {
      try {
        const created = await createDoctor(body);
        result.status = 'imported';
        result.id = created._id;
      } catch (error) {
        result.status = 'error';
        result.messages = messagesOf(error, DOCTOR_LABELS);
      }
    }
  }
  return { rows: results, counts: counts(results) };
}

/* ---------- templates ---------- */

export const employeeTemplate = () => templateOf('Employees', EMPLOYEE_COLUMNS);
export const doctorTemplate = () => templateOf('Doctors', DOCTOR_COLUMNS);
