import { DEFAULT_LICENSE_EXPIRY_WARNING_DAYS } from '../constants/policy';
import { STATUS_COLORS } from '../theme/status';

/*
 * Small helpers for creating, validating and displaying employees. Record ids (employees,
 * departments, positions…) are assigned by the API on create — only ids for entries nested
 * inside an employee record (history entries, attachments) are made here.
 */

export const SEX_OPTIONS = ['Male', 'Female'];

/** A name's suffix (optional), after the last name — "Juan Dela Cruz Jr." (backend lib/domain.js). */
export const NAME_SUFFIXES = ['Jr.', 'Sr.', 'I', 'II', 'III', 'IV', 'V'];

/**
 * Compliance documents an employee can attach, in the order they're shown.
 * Each becomes one optional file slot (`draft.complianceDocs[key]`) on the
 * form — see AttachmentField.
 */
export const COMPLIANCE_DOCS = [
  { key: 'coverLetter', label: 'Cover Letter / Application Letter' },
  { key: 'diploma', label: 'Diploma' },
  { key: 'tor', label: 'Transcript of Records (TOR)' },
  { key: 'boardCert', label: 'Board Certificate & Rating' },
  { key: 'license', label: 'License' },
  { key: 'trainingCert', label: 'Training Certificates' },
  { key: 'coePrevEmployment', label: 'COE (Previous Employment)' },
  { key: 'vaxxCard', label: 'Vaccination Card' },
  { key: 'barangayClearance', label: 'Barangay Clearance' },
  { key: 'policeClearance', label: 'Police Clearance' },
  { key: 'sss', label: 'SSS' },
  { key: 'philHealth', label: 'PHIC (PhilHealth)' },
  { key: 'pagIbig', label: 'Pag-IBIG' },
  { key: 'tin', label: 'T.I.N.' },
  { key: 'medicalCert', label: 'Medical Certificate' },
];

const emptyComplianceDocs = () => Object.fromEntries(COMPLIANCE_DOCS.map((d) => [d.key, null]));

/** "Ana" + "" + "Reyes" (+ "Jr.") -> "Ana Reyes Jr."; a blank part never leaves a double space. */
export const buildFullName = (firstName = '', middleName = '', lastName = '', nameSuffix = '') =>
  [firstName, middleName, lastName, nameSuffix].map((part) => (part ?? '').trim()).filter(Boolean).join(' ');

export const newEmployeeDraft = (departmentId = '') => ({
  id: null, // assigned by the API when the employee is created
  idNo: '',
  firstName: '',
  middleName: '',
  lastName: '',
  nameSuffix: '', // Jr., III… (NAME_SUFFIXES), optional
  position: '',
  departmentId,
  previousDepartmentId: '', // the department they were in right before their last transfer, if any
  sex: '',
  dateOfBirth: '',
  address: '',
  remarks: '', // free notes (their page's Remarks)
  email: '', // optional
  mobileNumber: '', // optional; saved as 11 digits, '09XXXXXXXXX'
  dateHired: '',
  status: '',
  statusDate: '',
  licenseNumber: '',
  licenseValidUntil: '',
  licenseHistory: [], // [{ id, date, fromValidUntil, toValidUntil, licenseNumber, remarks }] — PRC renewals, oldest first
  statusHistory: [], // [{ id, date, fromStatus, toStatus, remarks, message }]
  positionHistory: [], // [{ id, date, fromPosition, toPosition, fromDepartment, toDepartment, message }]
  leaveCredits: 0, // current paid-leave-credit balance
  leaveCreditHistory: [], // [{ id, date, delta, description }], oldest first
  idPicture: null, // File | null
  complianceDocs: emptyComplianceDocs(), // { [COMPLIANCE_DOCS key]: File | null }
  otherAttachments: [], // [{ id, label, file }] — freeform, in addition to the checklist above
  scheduleDepartmentIds: [], // other departments whose schedules they can be put on (their own always counts)
  shiftCodeIds: [], // the shift codes this employee can be given in a schedule (the Shifts button)
  shiftRanges: [], // [{ shiftCodeId, rangeId }] — which times of those codes they work (one or more per code)
  salaryOverride: null, // { amount, dailyRate, reason } — their own pay instead of their position's classification; null = follow it
});

let attachmentCounter = 0;
export const createAttachmentId = () => `att-${Date.now().toString(36)}-${attachmentCounter++}`;

/** The server's upload limit for one attachment (POST /files). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/**
 * `file` renamed after a document's name, keeping its extension ("NBI Clearance.pdf"), so the stored
 * file carries the name the user gave it. Characters a file name can't hold are dropped.
 */
export function fileNamedAfter(file, documentName) {
  const base = documentName.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Document';
  const dot = file.name.lastIndexOf('.');
  const extension = dot > 0 ? file.name.slice(dot) : '';
  return new File([file], `${base}${extension}`, { type: file.type, lastModified: file.lastModified });
}

/**
 * ID numbers are whole numbers from 1 ("15" — the biometric devices' User IDs are the same numbers).
 * The next one: one more than the highest so far, so the field usually doesn't need typing.
 */
export function suggestIdNo(employees) {
  const highest = employees.reduce((max, e) => (/^\d+$/.test(e.idNo ?? '') ? Math.max(max, Number(e.idNo)) : max), 0);
  return String(highest + 1);
}

/** "007" → "7"; anything that isn't digits is left as typed (the form then says why). */
export const normalizeIdNo = (value) => {
  const text = (value ?? '').trim();
  return /^\d{1,9}$/.test(text) ? String(Number(text)) : text;
};

const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Age in whole years as of today. Returns null if there's no (valid) date of birth. */
export function calculateAge(dateOfBirth) {
  const birth = parseDate(dateOfBirth);
  if (!birth) return null;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthdayThisYear =
    today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthdayThisYear) age -= 1;

  return age >= 0 ? age : null;
}

/** Months on probation before an employee becomes Regular. */
export const PROBATION_MONTHS = 6;

/**
 * "Jose T. Uy Jr.": the first name, the middle name as an initial, then the last name and suffix — for
 * lists, where full middle names crowd the column. Falls back to the stored full name.
 */
export function nameWithMiddleInitial(employee) {
  const first = employee?.firstName?.trim();
  const last = employee?.lastName?.trim();
  if (!first && !last) return employee?.name ?? '';
  const middle = employee?.middleName?.trim();
  return [first, middle ? `${middle[0].toUpperCase()}.` : '', last, employee?.nameSuffix?.trim()].filter(Boolean).join(' ');
}

/**
 * 'Probationary' for the first PROBATION_MONTHS after dateHired, 'Regular'
 * after that. Returns null when there's no (valid) hire date yet.
 */
export function employmentType(dateHired) {
  const hired = parseDate(dateHired);
  if (!hired) return null;

  const regularSince = new Date(hired);
  regularSince.setMonth(regularSince.getMonth() + PROBATION_MONTHS);
  return new Date() >= regularSince ? 'Regular' : 'Probationary';
}

/**
 * How long since dateHired, for the Employees list: "2 years 3 months" or "1 year" from the first
 * year; before that, months and days ("5 months 12 days", "3 months"), or just days ("12 days",
 * "Today") before the first whole month. A hire date still ahead reads "Starts in 4 days". Returns ''
 * when there's no (valid) hire date.
 */
export function lengthOfService(dateHired, today = new Date()) {
  const hired = parseDate(dateHired);
  if (!hired) return '';
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const dayNumber = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const days = dayNumber(today) - dayNumber(hired);
  if (days < 0) return `Starts in ${plural(-days, 'day')}`;

  // Whole months: a month counts once its day of the month comes round again.
  const months = (today.getFullYear() - hired.getFullYear()) * 12 + today.getMonth() - hired.getMonth() - (today.getDate() < hired.getDate() ? 1 : 0);
  if (months < 1) return days === 0 ? 'Today' : plural(days, 'day');
  const years = Math.floor(months / 12);
  if (years) return [plural(years, 'year'), months % 12 ? plural(months % 12, 'month') : ''].filter(Boolean).join(' ');

  // Under a year: the days since the last monthly anniversary too (the 31st falls back to a shorter
  // month's last day).
  const anniversaryMonth = new Date(hired.getFullYear(), hired.getMonth() + months, 1);
  const lastDay = new Date(anniversaryMonth.getFullYear(), anniversaryMonth.getMonth() + 1, 0).getDate();
  anniversaryMonth.setDate(Math.min(hired.getDate(), lastDay));
  const extraDays = dayNumber(today) - dayNumber(anniversaryMonth);
  return [plural(months, 'month'), extraDays ? plural(extraDays, 'day') : ''].filter(Boolean).join(' ');
}

/**
 * A pay tier in a line: "Minimum Salary — ₱15,000 · ₱695/day" (the daily rate only when it's set),
 * for the pickers and the employee form.
 */
export function salaryLabel(classification) {
  const monthly = formatCurrency(classification.amount) || 'not set';
  const daily = Number(classification.dailyRate) > 0 ? ` · ${formatCurrency(classification.dailyRate)}/day` : '';
  return `${classification.name} — ${monthly}${daily}`;
}

/** The most an override can be (the API enforces the same limits). */
export const SALARY_OVERRIDE_MAX = { amount: 100_000_000, dailyRate: 10_000_000 };

const positiveAmount = (value) => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * An employee's own salary as { amount, dailyRate, reason } — blank or invalid amounts as 0, the
 * reason trimmed — or null when they have none (they're paid their position's classification).
 */
export function salaryOverrideOf(value) {
  if (!value || typeof value !== 'object') return null;
  return { amount: positiveAmount(value.amount), dailyRate: positiveAmount(value.dailyRate), reason: (value.reason ?? '').trim() };
}

/**
 * What an employee is paid: their own override when they have one, otherwise their position's salary
 * `classification`. { name, amount, dailyRate, source }: `source` is 'override', 'classification' or
 * null (nothing set); `name` is always the classification's ('' without one), even when overridden.
 */
export function effectiveSalary(employee, classification = null) {
  const override = salaryOverrideOf(employee?.salaryOverride);
  const name = classification?.name ?? '';
  if (override) return { name, amount: override.amount, dailyRate: override.dailyRate, source: 'override' };
  if (classification) {
    return { name, amount: positiveAmount(classification.amount), dailyRate: positiveAmount(classification.dailyRate), source: 'classification' };
  }
  return { name, amount: 0, dailyRate: 0, source: null };
}

/** "₱20,000.00 / month · ₱900.00 / day" (each part only when it's set), or "Not set". */
export function salaryText({ amount, dailyRate } = {}) {
  const monthly = formatCurrency(amount) ? `${formatCurrency(amount)} / month` : '';
  const daily = formatCurrency(dailyRate) ? `${formatCurrency(dailyRate)} / day` : '';
  return [monthly, daily].filter(Boolean).join(' · ') || 'Not set';
}

/** '2026-01-05' -> 'Jan 5, 2026'. Empty/invalid dates return ''. */
export function formatDate(value) {
  const date = parseDate(value);
  return date ? date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

/** 25000 -> '₱25,000.00'. Anything not a positive number (unset, 0, NaN) returns ''. */
export function formatCurrency(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** 2 -> '2 credits'; 1 -> '1 credit'; 1.5 -> '1.5 credits'. */
export function formatLeaveCredits(amount) {
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  return `${n} ${n === 1 ? 'credit' : 'credits'}`;
}

/**
 * Positions assigned to a department — every position, when departmentId is
 * falsy. A position assigned to a main department also stays available to
 * that department's sub-departments (e.g. a "Nursing" position can still be
 * picked for "ICU"), but not the other way around.
 */
export function positionsForDepartment(positions, departmentId, departments = []) {
  if (!departmentId) return positions;
  const parentId = departments.find((d) => d.id === departmentId)?.parentId || '';
  return positions.filter((p) => p.departmentId === departmentId || (parentId && p.departmentId === parentId));
}

/** A department's own name, indented with "— " when it's a sub-department. */
export function departmentDisplayName(department) {
  return department.parentId ? `— ${department.name}` : department.name;
}

/**
 * {value,label} data for a department `<Select>`, indenting sub-departments
 * so the hierarchy reads clearly in a flat dropdown. Relies on `departments`
 * already listing each main department immediately followed by its own
 * sub-departments — see `insertDepartment`.
 */
/** A position's designation level (`authorityLevel`), highest first (Positions; orders a new schedule's employees). */
export const AUTHORITY_LEVELS = [
  { value: 'head', label: 'Head' },
  { value: 'unitHead', label: 'Unit Head' },
  { value: 'level3', label: 'Level III (Advanced)' },
  { value: 'level2', label: 'Level II (Elevated)' },
  { value: 'level1', label: 'Level I (Baseline)' },
];

export function departmentSelectData(departments) {
  return departments.map((d) => ({ value: d.id, label: departmentDisplayName(d) }));
}

/**
 * Reverse of `departmentDisplayName` — best-effort, since the position/department timeline logs
 * a department by its display name, not its id. Used only to restore a department when reverting
 * a logged change; returns undefined on no match (e.g. the department was since renamed).
 */
export function departmentIdByName(departments, name) {
  return departments.find((d) => departmentDisplayName(d) === name)?.id;
}

/**
 * Inserts a new department in display order: a main department (no
 * parentId) goes at the end, same as before; a sub-department is slotted
 * right after its parent's own last existing sub-department (or right after
 * the parent itself, if it has none yet) — so every flat `departments.map(...)`
 * elsewhere in the app naturally groups each parent with its children.
 */
export function insertDepartment(departments, department) {
  if (!department.parentId) return [...departments, department];

  const parentIndex = departments.findIndex((d) => d.id === department.parentId);
  if (parentIndex === -1) return [...departments, department];

  let insertAt = parentIndex + 1;
  while (insertAt < departments.length && departments[insertAt].parentId === department.parentId) insertAt++;

  return [...departments.slice(0, insertAt), department, ...departments.slice(insertAt)];
}

/** Swatches offered when picking a status's color in the Status tab. */
export const STATUS_COLOR_PALETTE = ['green', 'blue', 'teal', 'grape', 'orange', 'yellow', 'red', 'pink', 'indigo', 'cyan', 'gray'];

const FALLBACK_STATUS_COLORS = { active: 'green', resigned: 'gray', 'maternity leave': 'yellow' };

/**
 * Fallback badge color guessed from a status name — used when no matching
 * entry has a `color` set (or the name doesn't match any current status,
 * e.g. a renamed/removed one still sitting in old history). Prefer
 * `getStatusColor` wherever the `statuses` list is on hand.
 */
export const statusColor = (name = '') => FALLBACK_STATUS_COLORS[name.trim().toLowerCase()] ?? 'gray';

/** The color chosen for a status in the Status tab, falling back to the name-based guess above. */
export function getStatusColor(statuses, name) {
  return statuses.find((s) => s.name === name)?.color ?? statusColor(name);
}

/**
 * How many of `employees` hold each status — used by the Departments tab to show a status
 * breakdown alongside a plain headcount. Ordered to match the Status tab's own list (so it reads
 * the same way everywhere status shows up), then any status name that no longer exists there
 * (renamed or removed, but still sitting on an older employee record) grouped at the end in
 * whatever order it's first seen. Statuses with zero employees here are left out entirely.
 */
export function tallyByStatus(employees, statuses) {
  const counts = new Map();
  employees.forEach((employee) => {
    const name = employee.status || 'No status';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  });

  const known = statuses.map((s) => s.name).filter((name) => counts.has(name));
  const unknown = [...counts.keys()].filter((name) => !known.includes(name));

  return [...known, ...unknown].map((name) => ({
    name,
    count: counts.get(name),
    color: name === 'No status' ? 'gray' : getStatusColor(statuses, name),
  }));
}

/**
 * Whether an employee with `statusName` can be assigned shifts / shows up in a department's
 * schedule — configured per status in the Status tab. Defaults to true when the status can't be
 * found (e.g. no status chosen yet, or one that's since been renamed/removed) or predates this
 * setting, so nothing existing silently drops out of scheduling.
 */
export function isStatusSchedulable(statuses, statusName) {
  const status = statuses.find((s) => s.name === statusName);
  return status ? status.includedInScheduling !== false : true;
}

/**
 * Whether `statusName` requires a Department (and Position) — the Status tab's "Assignable with a
 * position and department". Off (a trainee not placed anywhere yet, say) they're optional: one may
 * still be given. No status yet: optional too. A status that can't be found counts as requiring one,
 * so nothing existing loses the check. The API applies the same rule.
 */
export function isPositionRequired(statuses, statusName) {
  if (!statusName) return false;
  const status = statuses.find((s) => s.name === statusName);
  return status ? status.assignablePositionDepartment !== false : true;
}

/** Whether `statusName` ends employment (the Status tab's "Ends employment" — Resigned, say). */
export function statusEndsEmployment(statuses, statusName) {
  return Boolean(statuses.find((s) => s.name === statusName)?.endsEmployment);
}

/**
 * For an employee whose status ends employment: { date } — the day it took effect (`statusDate`, a
 * Date, or null when it isn't set) — otherwise null.
 */
export function employmentEnd(employee, statuses) {
  if (!statusEndsEmployment(statuses, employee.status)) return null;
  return { date: parseDate(employee.statusDate) };
}

/** 'Regular', 'Probationary', 'Ended' (a status that ends employment) or null without a hire date. */
export function employmentLabel(employee, statuses) {
  return employmentEnd(employee, statuses) ? 'Ended' : employmentType(employee.dateHired);
}

/**
 * Their length of service (lengthOfService): to today — or, once their status ends employment, to
 * the day that status took effect (when it's set). Nothing ('') when it ended the very day they were
 * hired: there's no length of service to show.
 */
export function serviceLength(employee, statuses, today = new Date()) {
  const end = employmentEnd(employee, statuses)?.date;
  if (end && end.getTime() === parseDate(employee.dateHired)?.getTime()) return '';
  return lengthOfService(employee.dateHired, end ?? today);
}

/**
 * Returns { firstName?, lastName?, idNo?, departmentId?, dateOfBirth?, dateHired?,
 * statusDate?, licenseNumber?, licenseValidUntil? }. Position and status aren't
 * validated here — an employee is allowed to have neither set yet, the way
 * position already worked before this change.
 *
 * `positions` is only used to look up whether the CHOSEN position requires a
 * PRC license — pass the same list the form's Position dropdown uses. When it
 * does, the license number and its validity date become required.
 *
 * The status's effective date (`statusDate`) and the hire date may both be left blank while
 * they're still being found out; a hire date can't come after the status took effect.
 * Remarks explaining a status change are never required; log it plainly if
 * there's nothing more to say.
 *
 * `statuses` (optional) is used to check whether the chosen status requires a department
 * (`isPositionRequired`) — one like "Trainee" that doesn't, or no status yet, makes Department
 * optional instead of required.
 */
/**
 * A Philippine mobile number in any common form ('0917 123 4567', '+63 917-123-4567') as 11 digits
 * '09171234567', or null if it isn't one. The API normalises it the same way.
 */
export function normalizeMobileNumber(value) {
  const digits = value.replace(/[\s\-().]/g, '');
  let local = digits;
  if (digits.startsWith('+63')) local = `0${digits.slice(3)}`;
  else if (digits.startsWith('63') && digits.length === 12) local = `0${digits.slice(2)}`;
  else if (digits.startsWith('9') && digits.length === 10) local = `0${digits}`; // without the leading 0
  return /^09\d{9}$/.test(local) ? local : null;
}

/** '09171234567' → '0917 123 4567', for showing a saved number. */
export const formatMobileNumber = (value) => (/^09\d{9}$/.test(value ?? '') ? `${value.slice(0, 4)} ${value.slice(4, 7)} ${value.slice(7)}` : value ?? '');

export function validateEmployee(draft, existingEmployees, positions = [], statuses = []) {
  const errors = {};

  // Optional contact details: checked only when filled in.
  const email = (draft.email ?? '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address';
  const mobile = (draft.mobileNumber ?? '').trim();
  if (mobile && !normalizeMobileNumber(mobile)) errors.mobileNumber = 'Enter a mobile number like 0917 123 4567';
  const idNo = normalizeIdNo(draft.idNo);
  const savedIdNo = existingEmployees.find((e) => e.id === draft.id)?.idNo;

  if (!draft.firstName?.trim()) errors.firstName = 'Enter a first name';
  if (!draft.lastName?.trim()) errors.lastName = 'Enter a last name';

  if (!idNo) errors.idNo = 'Enter an ID number';
  // A whole number from 1 — except one kept from before in another style, until it's changed.
  else if (idNo !== savedIdNo && !(/^\d+$/.test(idNo) && Number(idNo) >= 1)) errors.idNo = 'Use a whole number from 1, e.g. 15';
  else if (existingEmployees.some((e) => e.id !== draft.id && e.idNo.toLowerCase() === idNo.toLowerCase())) {
    errors.idNo = 'ID number already in use';
  }

  if (!draft.departmentId && isPositionRequired(statuses, draft.status)) errors.departmentId = 'Choose a department';

  const birth = parseDate(draft.dateOfBirth);
  if (draft.dateOfBirth && !birth) errors.dateOfBirth = 'Enter a valid date';
  else if (birth && birth > new Date()) errors.dateOfBirth = "Date of birth can't be in the future";

  const hired = parseDate(draft.dateHired);
  if (draft.dateHired && !hired) errors.dateHired = 'Enter a valid date';
  else if (hired && birth && hired < birth) errors.dateHired = "Can't be hired before they were born";

  if (draft.status && draft.statusDate) {
    const statusDate = parseDate(draft.statusDate);
    if (!statusDate) errors.statusDate = 'Enter a valid date';
    else if (statusDate > new Date() && draft.statusDate !== draft.dateHired) errors.statusDate = "Can't be in the future";
    else if (hired && statusDate < hired) errors.dateHired = `Can't be after the status took effect (${formatDate(draft.statusDate)})`;
  }

  // A licensed position shows the license fields; both may be left blank (filled in later).
  const selectedPosition = positions.find((p) => p.name === draft.position);
  if (selectedPosition?.requiresLicense && draft.licenseValidUntil && !parseDate(draft.licenseValidUntil)) {
    errors.licenseValidUntil = 'Enter a valid date';
  }

  // A salary override needs a monthly salary or a daily rate (either; both may be given).
  if (draft.salaryOverride) {
    const { amount, dailyRate } = salaryOverrideOf(draft.salaryOverride);
    if (!(amount > 0 || dailyRate > 0)) errors.salaryOverride = 'Enter a monthly salary or a daily rate';
    else if (amount > SALARY_OVERRIDE_MAX.amount) errors.salaryOverride = `The monthly salary can't be more than ${formatCurrency(SALARY_OVERRIDE_MAX.amount)}`;
    else if (dailyRate > SALARY_OVERRIDE_MAX.dailyRate) errors.salaryOverride = `The daily rate can't be more than ${formatCurrency(SALARY_OVERRIDE_MAX.dailyRate)}`;
  }

  return errors;
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;

/** '842 KB' / '2.3 MB' — a human size for an attached file. */
export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}


const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Where a license stands relative to today: 'expired', 'expiring' (within `warningDays` days —
 * Employee Management › Configuration) or 'valid'. Returns null when there's no (valid) validity date.
 */
export function getLicenseStatus(validUntil, warningDays = DEFAULT_LICENSE_EXPIRY_WARNING_DAYS) {
  const date = parseDate(validUntil);
  if (!date) return null;

  const daysLeft = Math.floor((date.getTime() - Date.now()) / DAY_MS);
  if (daysLeft < 0) return { key: 'expired', label: 'Expired', color: STATUS_COLORS.danger };
  if (daysLeft <= warningDays) return { key: 'expiring', label: 'Expires soon', color: STATUS_COLORS.warning };
  return { key: 'valid', label: 'Valid', color: STATUS_COLORS.success };
}

let historyCounter = 0;
export const createHistoryId = () => `hist-${Date.now().toString(36)}-${historyCounter++}`;

/**
 * A single change-log entry for a status change, ready to display or store —
 * e.g. { message: "Ana Reyes status changed to Resigned", date: '2026-09-25', ... }.
 * `toStatus`/`fromStatus` may be '' (no status set). `date` is the status's
 * own effective date (`draft.statusDate`), not necessarily today; `fromDate` is when the status
 * it changes from took effect, so undoing the change can put that date back.
 */
export function buildStatusChangeEntry(employeeName, fromStatus, toStatus, remarks, date, fromDate = '') {
  return {
    id: createHistoryId(),
    date,
    fromStatus,
    fromDate,
    toStatus,
    remarks: remarks.trim(),
    message: `${employeeName || 'This employee'} status changed to ${toStatus || 'none'}`,
  };
}

let positionHistoryCounter = 0;
export const createPositionHistoryId = () => `poshist-${Date.now().toString(36)}-${positionHistoryCounter++}`;

/**
 * A single change-log entry for a position and/or department change —
 * simpler than a status change entry: no remarks, and `date` is just today
 * (when the change was recorded), not a user-entered effective date. Only
 * the fields that actually changed drive the message; the other pair is
 * still recorded (from === to) for context.
 */
export function buildPositionChangeEntry(employeeName, fromPosition, toPosition, fromDepartment, toDepartment, date, remarks = '') {
  const positionChanged = fromPosition !== toPosition;
  const departmentChanged = fromDepartment !== toDepartment;
  const name = employeeName || 'This employee';
  let message;
  if (positionChanged && departmentChanged) {
    message = `${name} moved to ${toDepartment || 'no department'} as ${toPosition || 'none'}`;
  } else if (departmentChanged) {
    message = `${name} moved to ${toDepartment || 'no department'}`;
  } else {
    message = `${name} position changed to ${toPosition || 'none'}`;
  }
  return {
    id: createPositionHistoryId(),
    date,
    fromPosition,
    toPosition,
    fromDepartment,
    toDepartment,
    remarks: remarks.trim(),
    message,
  };
}

let leaveCreditCounter = 0;
export const createLeaveCreditId = () => `leave-${Date.now().toString(36)}-${leaveCreditCounter++}`;

/**
 * A single leave-credit adjustment — `delta` is positive for credits added
 * (a description/justification is required for these) or negative for
 * credits used, typically consumed via the schedule.
 */
export function buildLeaveCreditEntry(delta, description, date) {
  return {
    id: createLeaveCreditId(),
    date,
    delta,
    description: description.trim(),
  };
}

/* ---------- PRC license renewals ---------- */

/** A PRC license is renewed for this many years at a time (used only to suggest the new expiry). */
export const LICENSE_RENEWAL_YEARS = 3;

let licenseRenewalCounter = 0;
export const createLicenseRenewalId = () => `licrenew-${Date.now().toString(36)}-${licenseRenewalCounter++}`;

const toIsoDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * A suggested new "valid until" for a renewal: three years on from whichever is later, the current
 * expiry or today — so renewing early extends the existing term instead of eating into it, and
 * renewing a license that already lapsed counts from today.
 */
export function suggestRenewalValidUntil(currentValidUntil, today = new Date()) {
  const current = parseDate(currentValidUntil);
  const base = current && current > today ? new Date(current) : new Date(today);
  base.setFullYear(base.getFullYear() + LICENSE_RENEWAL_YEARS);
  return toIsoDate(base);
}

/** Problems with a renewal about to be recorded, by field (empty object = fine). */
export function validateLicenseRenewal({ renewedOn, newValidUntil, currentValidUntil }, today = new Date()) {
  const errors = {};
  const renewed = parseDate(renewedOn);
  if (!renewedOn) errors.renewedOn = 'Enter the renewal date';
  else if (!renewed) errors.renewedOn = 'Enter a valid date';
  else if (renewed > today) errors.renewedOn = "The renewal date can't be in the future";

  const until = parseDate(newValidUntil);
  const current = parseDate(currentValidUntil);
  if (!newValidUntil) errors.newValidUntil = 'Enter the new validity date';
  else if (!until) errors.newValidUntil = 'Enter a valid date';
  else if (current && until <= current) errors.newValidUntil = 'Must be later than the current validity date';
  else if (renewed && until <= renewed) errors.newValidUntil = 'Must be after the renewal date';
  return errors;
}

/** One logged renewal — the term it extended from and to, when it was renewed, and any note. */
export function buildLicenseRenewalEntry({ renewedOn, fromValidUntil, toValidUntil, licenseNumber, remarks }) {
  return {
    id: createLicenseRenewalId(),
    date: renewedOn,
    fromValidUntil: fromValidUntil || '',
    toValidUntil,
    licenseNumber: licenseNumber || '',
    remarks: (remarks || '').trim(),
  };
}

/** How far off (or overdue) a validity date is, in words: "due in 24 days", "5 days overdue", "due today". */
export function licenseDueText(validUntil, today = new Date()) {
  const due = parseDate(validUntil);
  if (!due) return '';
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((due - start) / DAY_MS);
  if (days === 0) return 'due today';
  if (days > 0) return `due in ${days} ${days === 1 ? 'day' : 'days'}`;
  return `${-days} ${-days === 1 ? 'day' : 'days'} overdue`;
}
