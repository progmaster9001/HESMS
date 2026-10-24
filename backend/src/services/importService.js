import { HttpError, badRequest } from '../lib/httpErrors.js';
import { NAME_SUFFIXES, fullName, normalizeNameSuffix } from '../lib/domain.js';
import { cellOf, dateOf, keyOf, readSheet, templateOf, textOf } from '../lib/spreadsheet.js';
import { Department, Doctor, Employee, Position, Status } from '../models/index.js';
import { validateEmployee } from '../validators/employeeValidator.js';
import { createDoctor, doctorErrors } from './doctorService.js';
import { createEmployee, updateEmployee } from './employeeService.js';

/**
 * Importing employees and doctors from an Excel file (Employees and Doctors Directory pages,
 * "Import"). The same file is sent twice: first to check it (nothing saved - every row comes back
 * ready, already there, or with what's wrong), then to import it, when the ready rows are saved
 * one by one through the same rules as the forms (validateEmployee / the directory's own checks).
 *
 *   - Employees: ID No., First Name, Middle Name, Last Name, Suffix, Sex, Date of Birth, Date Hired, Status,
 *     Department, Position, License No., License Valid Until (the last two optional).
 *     A row whose ID No. is already someone's updates them with what it fills in differently (the
 *     user can untick any update); a blank cell never erases anything. A department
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
    note: 'Required. A whole number from 1 - the same number as on the biometric device (15, not 015 or E-015). An ID No. already in HESMS updates that employee with the cells filled in; blank cells change nothing.' },
  { field: 'firstName', heading: 'First Name', also: ['givenname'], width: 18, required: true, note: 'Required.' },
  { field: 'middleName', heading: 'Middle Name', also: [], width: 16, note: 'Optional.' },
  { field: 'lastName', heading: 'Last Name', also: ['surname', 'familyname'], width: 18, required: true, note: 'Required.' },
  { field: 'nameSuffix', heading: 'Suffix', also: ['namesuffix', 'extension', 'nameextension'], width: 8, text: true,
    note: `Optional. After the last name: ${NAME_SUFFIXES.join(', ')} (capitals and the dot don't matter).` },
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
  update: rows.filter((r) => r.status === 'update').length,
  updated: rows.filter((r) => r.status === 'updated').length,
  kept: rows.filter((r) => r.status === 'kept').length,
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
  nameSuffix: 'Suffix',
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

/** Today on the server's clock, 'YYYY-MM-DD' - when a change made by an import is recorded. */
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** 'YYYY-MM-DD' as people write it here (10/27/1979); blank as "(blank)". */
const shownDate = (iso) => {
  if (!iso) return '(blank)';
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
};
const shown = (text) => (text ? String(text) : '(blank)');

/**
 * POST /employees/import-sheet/check (`commit` false) and /employees/import-sheet (true).
 * `scope`: the departments the user may add employees to (null = all).
 *
 * A row whose ID No. is new adds an employee. One whose ID No. someone already has updates them
 * with what the row says differently ('update', listing `changes`) - only the cells filled in, so a
 * blank never erases anything - or, when nothing differs, is left alone ('exists'). On import,
 * `skipRows` (sheet row numbers) are updates the user unticked: left as they are ('kept').
 * A status, department or position change is recorded in the employee's history as the form does
 * (a status change effective today).
 */
export async function importEmployees(file, scope, { commit, skipRows = [] }) {
  const sheet = await sheetRows(file, EMPLOYEE_COLUMNS);
  const skip = new Set(skipRows.map(Number));
  const departments = await Department.find({}, { name: 1, parentId: 1 }).lean();
  const departmentsNamed = new Map();
  for (const d of departments) {
    const key = d.name.trim().toLowerCase();
    departmentsNamed.set(key, [...(departmentsNamed.get(key) ?? []), d]);
  }
  const departmentById = new Map(departments.map((d) => [String(d._id), d]));
  const departmentName = (id) => departmentById.get(String(id ?? ''))?.name ?? '';
  // Position names are unique, capitals aside.
  const positionsNamed = new Map(
    (await Position.find({}, { name: 1, departmentId: 1, requiresLicense: 1 }).lean()).map((p) => [p.name.trim().toLowerCase(), p])
  );
  // Status names, capitals aside; each says whether its holders need a department and position.
  const statusesNamed = new Map(
    (await Status.find({}, { name: 1, assignablePositionDepartment: 1 }).lean()).map((s) => [s.name.trim().toLowerCase(), s])
  );

  // The ID No. as it will be saved (15 for "015").
  const savedIdOf = (idNo) => (/^\d{1,9}$/.test(idNo) ? String(Number(idNo)) : idNo);
  const idOfRow = ({ value }) => savedIdOf(textOf(value('idNo')).replace(/\.0+$/, ''));
  // The employees the file names by ID No., whole - to compare with and update.
  const existing = new Map(
    (await Employee.find({ idNo: { $in: [...new Set(sheet.map(idOfRow).filter(Boolean))] } })).map((e) => [String(e.idNo), e])
  );
  const firstRowOf = new Map(); // ID No. → the row it first appeared on in this file

  const results = [];
  for (const sheetRow of sheet) {
    const { row, value } = sheetRow;
    const messages = [];
    const idNo = textOf(value('idNo')).replace(/\.0+$/, '');
    const savedId = savedIdOf(idNo);
    const current = savedId ? existing.get(savedId) : null;

    // What the row fills in (blank cells say nothing), each checked on its own.
    const given = {};
    for (const field of ['firstName', 'middleName', 'lastName', 'licenseNumber']) {
      const text = textOf(value(field));
      if (text) given[field] = text;
    }
    const suffixText = textOf(value('nameSuffix'));
    if (suffixText) {
      given.nameSuffix = normalizeNameSuffix(suffixText);
      if (given.nameSuffix === null) {
        delete given.nameSuffix;
        messages.push(`Suffix: use ${NAME_SUFFIXES.join(', ')} (or leave it blank)`);
      }
    }
    const sex = textOf(value('sex'));
    if (sex) {
      given.sex = SEX[sex.toLowerCase()];
      if (!given.sex) messages.push('Sex: write Male or Female (or M / F)');
    }
    for (const [field, label] of [['dateOfBirth', 'Date of Birth'], ['dateHired', 'Date Hired'], ['licenseValidUntil', 'License Valid Until']]) {
      const date = dateOf(value(field));
      if (date.error) messages.push(`${label}: ${date.error}`);
      else if (date.value) given[field] = date.value;
    }
    const statusName = textOf(value('status'));
    const status = statusName ? statusesNamed.get(statusName.toLowerCase()) : null;
    if (statusName && !status) messages.push(`Status: no status is named "${statusName}"`);
    if (status) given.status = status.name;
    const departmentText = textOf(value('department'));
    if (departmentText) {
      const matches = departmentsNamed.get(departmentText.toLowerCase()) ?? [];
      if (matches.length === 0) messages.push(`Department: no department is named "${departmentText}"`);
      else if (matches.length > 1) messages.push(`Department: more than one department is named "${departmentText}"`);
      else if (scope && !scope.has(String(matches[0]._id))) messages.push(`Department: ${departmentText} isn't one of your departments`);
      else given.departmentId = String(matches[0]._id);
    }
    const positionText = textOf(value('position'));
    const position = positionText ? positionsNamed.get(positionText.toLowerCase()) : null;
    if (positionText && !position) messages.push(`Position: no position is named "${positionText}"`);
    if (position) given.position = position.name;

    const name = current
      ? fullName(given.firstName ?? current.firstName, given.middleName ?? current.middleName, given.lastName ?? current.lastName, given.nameSuffix ?? current.nameSuffix)
      : fullName(given.firstName, given.middleName, given.lastName, given.nameSuffix);
    const finalDepartmentId = given.departmentId ?? (current ? String(current.departmentId ?? '') : '');
    const result = { row, id: idNo, name, detail: departmentName(finalDepartmentId) || departmentText, status: 'ready', messages };
    results.push(result);

    // The position must belong to the (resulting) department or its main department, as on the form.
    if (position && finalDepartmentId) {
      const department = departmentById.get(finalDepartmentId);
      const allowed = department ? [String(department._id), String(department.parentId ?? '')] : [];
      if (department && !allowed.includes(String(position.departmentId))) {
        messages.push(`Position: ${position.name} belongs to ${departmentName(position.departmentId) || 'another department'}, not ${department.name}`);
      }
    }

    if (savedId && firstRowOf.has(savedId)) messages.push(`ID No.: the same as row ${firstRowOf.get(savedId)}`);
    else if (savedId) firstRowOf.set(savedId, row);

    // Merges a validator's messages in, without repeating a column already explained above.
    const addValidatorMessages = (error) => {
      const said = new Set(messages.map((m) => m.split(':')[0]));
      for (const message of messagesOf(error, EMPLOYEE_LABELS)) {
        if (!said.has(message.split(':')[0])) messages.push(message);
      }
    };

    /* ----- someone already has this ID No.: update what differs ----- */
    if (current) {
      if (scope && !scope.has(String(current.departmentId ?? ''))) {
        result.status = 'error';
        result.messages = [`ID No. ${savedId} is ${current.name}, in a department that isn't one of yours`];
        continue;
      }
      if (messages.length > 0) {
        result.status = 'error';
        continue;
      }
      const base = JSON.parse(JSON.stringify(current)); // as the API sends it - files, shift codes and histories included
      const changes = [];
      const next = { ...base };
      for (const [field, label, show] of [
        ['firstName', 'First Name', shown],
        ['middleName', 'Middle Name', shown],
        ['lastName', 'Last Name', shown],
        ['nameSuffix', 'Suffix', shown],
        ['sex', 'Sex', shown],
        ['dateOfBirth', 'Date of Birth', shownDate],
        ['dateHired', 'Date Hired', shownDate],
        ['licenseNumber', 'License No.', shown],
        ['licenseValidUntil', 'License Valid Until', shownDate],
      ]) {
        if (given[field] !== undefined && given[field] !== (base[field] ?? '')) {
          changes.push(`${label}: ${show(base[field])} → ${show(given[field])}`);
          next[field] = given[field];
        }
      }
      const today = todayKey();
      if (given.status !== undefined && given.status !== (base.status ?? '')) {
        changes.push(`Status: ${shown(base.status)} → ${given.status}`);
        next.status = given.status;
        next.statusDate = today;
        next.statusHistory = [
          ...(base.statusHistory ?? []),
          {
            id: `import-${Date.now().toString(36)}-${row}`,
            date: today,
            fromStatus: base.status ?? '',
            fromDate: base.statusDate ?? '',
            toStatus: given.status,
            remarks: 'Imported from Excel',
            message: `${name || 'This employee'} status changed to ${given.status}`,
          },
        ];
      }
      const departmentChanged = given.departmentId !== undefined && given.departmentId !== String(base.departmentId ?? '');
      const positionChanged = given.position !== undefined && given.position !== (base.position ?? '');
      if (departmentChanged) {
        changes.push(`Department: ${shown(departmentName(base.departmentId))} → ${departmentName(given.departmentId)}`);
        next.departmentId = given.departmentId;
        next.previousDepartmentId = base.departmentId || null;
      }
      if (positionChanged) {
        changes.push(`Position: ${shown(base.position)} → ${given.position}`);
        next.position = given.position;
      }
      if (departmentChanged || positionChanged) {
        const toDepartment = departmentName(next.departmentId);
        const who = name || 'This employee';
        next.positionHistory = [
          ...(base.positionHistory ?? []),
          {
            id: `import-${Date.now().toString(36)}-${row}`,
            date: today,
            fromPosition: base.position ?? '',
            toPosition: next.position ?? '',
            fromDepartment: departmentName(base.departmentId),
            toDepartment,
            remarks: 'Imported from Excel',
            message: departmentChanged
              ? positionChanged
                ? `${who} moved to ${toDepartment || 'no department'} as ${next.position || 'none'}`
                : `${who} moved to ${toDepartment || 'no department'}`
              : `${who} position changed to ${next.position || 'none'}`,
          },
        ];
      }

      if (changes.length === 0) {
        result.status = 'exists';
        result.messages = [`ID No. ${savedId} is already ${current.name}, with nothing different`];
        continue;
      }
      try {
        await validateEmployee(next, current);
      } catch (error) {
        addValidatorMessages(error);
      }
      if (messages.length > 0) {
        result.status = 'error';
        continue;
      }
      result.status = 'update';
      result.changes = changes;
      if (commit) {
        if (skip.has(row)) {
          result.status = 'kept';
          result.messages = ['Left as it was'];
          continue;
        }
        try {
          await updateEmployee(String(current._id), next, scope);
          result.status = 'updated';
        } catch (error) {
          result.status = 'error';
          result.messages = messagesOf(error, EMPLOYEE_LABELS);
        }
      }
      continue;
    }

    /* ----- a new ID No.: add the employee ----- */
    if (!statusName) messages.push('Status: Choose a status');
    // A status like Trainee isn't placed anywhere yet: no department needed.
    const needsDepartment = status ? status.assignablePositionDepartment !== false : true;
    if (!departmentText && needsDepartment) messages.push('Department: Choose a department');

    // The status takes effect on the hire date - as the form does for someone new.
    const body = {
      idNo,
      firstName: given.firstName ?? '',
      middleName: given.middleName ?? '',
      lastName: given.lastName ?? '',
      nameSuffix: given.nameSuffix ?? '',
      sex: given.sex ?? '',
      dateOfBirth: given.dateOfBirth ?? '',
      dateHired: given.dateHired ?? '',
      status: given.status ?? '',
      statusDate: given.status ? given.dateHired ?? '' : '',
      departmentId: given.departmentId,
      position: given.position ?? '',
      licenseNumber: given.licenseNumber ?? '',
      licenseValidUntil: given.licenseValidUntil ?? '',
    };
    try {
      await validateEmployee(body, null);
    } catch (error) {
      // The department was checked above, in plain words (the validator stops before its database
      // checks - department, position - on other errors).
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
