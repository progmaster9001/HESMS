/**
 * SAMPLE DATA for `npm run seed` (development/demo only — never loaded automatically).
 * --------------------------------------------------------------------------------------
 * The data the frontend's former in-browser mock started with. The `id`s below are seed KEYS
 * (e.g. 'nursing', 'emp-1'): seed.js maps each to a real MongoDB ObjectId and rewrites every
 * reference to it. Passwords are hashed by seed.js before anything is stored.
 *
 *   departments : { id, name, parentId }   parentId is '' for a main department, or another
 *                 department's id to make this one its sub-department (one level deep only) —
 *                 e.g. Nursing split into ICU/ER/Ward. A sub-department is a full department
 *                 everywhere else (positions, employees, the schedule); employees are matched to
 *                 it by exact id, not rolled up to its parent, but a position or shift code
 *                 assigned to a main department is also available to its sub-departments.
 *   employees   : { id, idNo, departmentId, firstName, middleName, lastName, name,
 *                   position, sex, dateOfBirth, address, dateHired, status,
 *                   statusDate, licenseNumber, licenseValidUntil, statusHistory,
 *                   leaveCredits, leaveCreditHistory }
 *                 (id unique across ALL departments). `name` is the combined display
 *                 name (firstName + middleName + lastName) — kept in sync by the form,
 *                 not edited directly; everything else (avatars, search, the schedule,
 *                 printouts) still just reads `name`.
 *                 `position` and `status` are the .name of an entry below, matched by string.
 *                 Age isn't stored — it's calculated from dateOfBirth wherever it's shown.
 *                 `statusDate` is when the CURRENT status took effect — required for
 *                 whatever status is set, not just "Resigned".
 *                 The two license fields only matter when the chosen position has requiresLicense: true.
 *                 `statusHistory`: [{ id, date, fromStatus, toStatus, remarks, message }], oldest first —
 *                 a dated log of status changes, appended to whenever Status changes in the employee form.
 *                 `leaveCredits` is the current paid-leave-credit balance; `leaveCreditHistory`:
 *                 [{ id, date, delta, description }], oldest first — positive delta is credits added
 *                 (always has a description/justification), negative is credits used (typically
 *                 consumed via the schedule). Employment type (Probationary / Regular) isn't stored —
 *                 it's derived from dateHired, six months being the cutoff.
 *   positions   : { id, name, suffix, requiresLicense, canSign, departmentId, salaryClassificationId }   suffix
 *                 auto-fills once picked (e.g. RN) and prints after the employee's name on the
 *                 schedule; canSign allows employees with that position to be picked as a schedule's
 *                 signatory (Create Schedule / preset — off until ticked in the Positions dialog); requiresLicense makes the employee form require a
 *                 PRC license number; departmentId is which department this position belongs to — the
 *                 employee form only offers positions matching the department already chosen there;
 *                 salaryClassificationId points at an entry in salaryClassifications below, chosen from
 *                 a dropdown on the Positions tab (the amount itself lives on the classification, set
 *                 from the Salaries tab)
 *   salaryClassifications : { id, name, amount }   named pay tiers (e.g. "Minimum Salary") that
 *                 positions are assigned to, managed from the Salaries tab
 *   statuses    : { id, name, color }   color is a Mantine color name, badge color for that status
 *   shiftCodes  : { id, name, code, background, color, group, period, isHoliday,
 *                   consumesLeaveCredit, value, ranges: [{ id, start: 'HH:mm', end: 'HH:mm' }],
 *                   departments: [departmentId, ...] }   departments only ever lists main
 *                 departments (a shift assigned to one is automatically available to all of
 *                 its sub-departments too, so there's no need to list those separately);
 *                 `value` is the shift's workload weight (0, 0.5, 1, 1.5, 2, ...) — 0 for a shift
 *                 with no work (a day off, leave, absence, etc.), 1 for a full day
 *   schedule    : { [employeeId]: { 'YYYY-MM-DD': code } }
 *   users       : { id, name, email, username, password, role, scope }   app accounts that can sign in and
 *                 use this app (Users page) — distinct from `employees` above, who are the hospital
 *                 staff being scheduled, not people who sign in here. `role` is one of the app's
 *                 roles (DEFAULT_ROLES to start), and its access matrix decides what they can see.
 *                 `scope` ({ limited, departmentIds }) optionally limits a user to specific departments —
 *                 and so to those departments' employees and schedules — see permissions.js.
 *                 Sign-in is checked by the mock server (handlers/auth.js) against plain-text
 *                 passwords in memory — demo-grade only; the real backend must hash them.
 *
 * `group` says which colored "Total" column of the schedule a code counts toward:
 *   'present' | 'phyOff' | 'incentive' | 'unpaid' | 'onCall' | ''  ('' = not counted)
 * `period` says what time of day a code represents, used to tally AM/PM/Night shifts:
 *   'am' | 'day' | 'pm' | 'night' | ''  ('' = none — a day off, or a duty spanning more than one period)
 * `isHoliday` flags a code as holiday-related (duty worked on one, or the holiday off itself) —
 *   used to tally holiday duty in an employee's workload (only counts when it's also worked,
 *   i.e. its `group` is one that counts as present/on-call, not a holiday taken off)
 * `consumesLeaveCredit` flags a code as deducting one of the employee's leave credits whenever
 *   it's assigned to them — the deduction and its date are derived live from the schedule, not
 *   stored separately, so it always matches whatever is actually scheduled
 */

import { ADMIN_ROLE, DEFAULT_POLICY } from '../lib/domain.js';

const DEFAULT_BASE_LEAVE_CREDITS = DEFAULT_POLICY.baseLeaveCredits;

/** 'Regular' six months after the hire date, 'Probationary' before (as the frontend derives it). */
function employmentType(dateHired) {
  const hired = new Date(`${dateHired}T00:00:00`);
  if (Number.isNaN(hired.getTime())) return null;
  hired.setMonth(hired.getMonth() + 6);
  return new Date() >= hired ? 'Regular' : 'Probationary';
}

/* ------------------------------------------------------------------ */
/* Departments                                                         */
/* ------------------------------------------------------------------ */

// Nursing is split into a few sub-departments as a demo of the feature —
// each is a full department in its own right (schedulable, assignable to
// positions and employees), it just remembers its parent via `parentId`.
// Every other department here is a plain main department (`parentId: ''`).
export const sampleDepartments = [
  { id: 'accounting', name: 'Accounting', parentId: '' },
  { id: 'offices', name: 'Offices', parentId: '' },
  { id: 'nursing', name: 'Nursing', parentId: '' },
  { id: 'nursing-icu', name: 'ICU', parentId: 'nursing' },
  { id: 'nursing-er', name: 'ER', parentId: 'nursing' },
  { id: 'nursing-ward', name: 'Ward', parentId: 'nursing' },
  { id: 'dietary', name: 'Dietary', parentId: '' },
  { id: 'drivers', name: 'Drivers-with OC', parentId: '' },
  { id: 'laboratory', name: 'Laboratory', parentId: '' },
];

/* ------------------------------------------------------------------ */
/* Employees                                                           */
/* ------------------------------------------------------------------ */

const ADDRESSES = [
  'Corrales Ave, Cagayan de Oro City',
  'Capistrano St, Cagayan de Oro City',
  'Kauswagan, Cagayan de Oro City',
  'Carmen, Cagayan de Oro City',
  'Nazareth, Cagayan de Oro City',
  'Lapasan, Cagayan de Oro City',
  'Macasandig, Cagayan de Oro City',
  'Gusa, Cagayan de Oro City',
];

const pad2 = (n) => String(n).padStart(2, '0');

/** A stable, made-up date built from the employee number — not a real birthday. */
const demoDate = (year, seed) => `${year}-${pad2((seed % 12) + 1)}-${pad2((seed % 27) + 1)}`;

const addMonths = (dateStr, months) => {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/**
 * Per-position metadata: the suffix that auto-fills once a position is picked
 * (e.g. "Registered Nurse" → "RN"), and whether it requires a PRC license
 * number. Only filled in here where a title clearly implies a license
 * (nursing, med tech, dietetics) — verify/adjust the rest in the Positions
 * tab, since e.g. not every "Accountant" is a CPA.
 */
const LICENSE_INFO = {
  'Head Nurse': { suffix: 'RN', requiresLicense: true },
  'Staff Nurse': { suffix: 'RN', requiresLicense: true },
  'Medical Technologist': { suffix: 'RMT', requiresLicense: true },
  'Lab Supervisor': { suffix: 'RMT', requiresLicense: true },
  Dietitian: { suffix: 'RD', requiresLicense: true },
};

let employeeNo = 1;
const employee = (departmentId, name, position) => {
  const n = employeeNo++;
  // All 30 sample names below are plain "First Last" — splitting on the first
  // space is safe here; middleName is left blank since none are supplied.
  const [firstName, ...lastParts] = name.trim().split(/\s+/);
  const lastName = lastParts.join(' ');
  const middleName = '';

  const sex = n % 2 === 0 ? 'Female' : 'Male';
  const age = 23 + ((n * 7) % 32); // 23–54
  const dateOfBirth = demoDate(2026 - age, n * 3);
  const yearsOfService = 1 + (n % 8); // 1–8 years
  const hireYear = 2026 - yearsOfService;
  // Employee #1 is hired relative to the REAL today (~2 months ago) so the
  // demo always has one Probationary example; everyone else keeps the fixed
  // multi-year history above (they're all long since Regular either way).
  let dateHired = demoDate(hireYear, n * 5);
  if (n === 1) {
    const recent = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    dateHired = `${recent.getFullYear()}-${pad2(recent.getMonth() + 1)}-${pad2(recent.getDate())}`;
  }
  const status = n % 11 === 0 ? 'Resigned' : sex === 'Female' && n % 9 === 0 ? 'Maternity Leave' : 'Active';
  // When the CURRENT status took effect. Active is effective as of the hire
  // date; anything else is a year or so after that, capped so it's always
  // safely in the past.
  const statusDate = status === 'Active' ? dateHired : demoDate(Math.min(hireYear + 1, 2025), n * 11);

  const licensed = Boolean(LICENSE_INFO[position]?.requiresLicense);
  const licenseNumber = licensed ? `PRC-${100000 + ((n * 37) % 900000)}` : '';
  // Spread relative to the REAL today (±~200/320 days), so the demo always shows
  // a realistic mix of Valid / Expires soon / Expired badges, however long from
  // now this data actually runs.
  let licenseValidUntil = '';
  if (licensed) {
    const offsetDays = ((n * 53) % 500) - 180;
    const validDate = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
    licenseValidUntil = `${validDate.getFullYear()}-${pad2(validDate.getMonth() + 1)}-${pad2(validDate.getDate())}`;
  }

  // One example log entry for anyone seeded as Resigned, so the Status history
  // section in the form has something to show out of the box.
  const statusHistory =
    status === 'Resigned'
      ? [
          {
            id: `hist-seed-${n}`,
            date: statusDate,
            fromStatus: 'Active',
            toStatus: 'Resigned',
            remarks: 'Voluntary resignation.',
            message: `${name} status changed to Resigned`,
          },
        ]
      : [];

  // Regular employees start with one year's worth of credits, accrued the
  // day probation ended; #11 also gets an example of one being used, so the
  // form's leave-credit timeline has both kinds of entry to show out of the box.
  const regular = employmentType(dateHired) === 'Regular';
  let leaveCredits = regular ? DEFAULT_BASE_LEAVE_CREDITS : 0;
  const leaveCreditHistory = regular
    ? [
        {
          id: `leave-seed-${n}-accrual`,
          date: addMonths(dateHired, 6),
          delta: DEFAULT_BASE_LEAVE_CREDITS,
          description: 'Annual accrual upon regularization.',
        },
      ]
    : [];
  if (n === 11 && regular) {
    leaveCredits -= 1;
    leaveCreditHistory.push({
      id: `leave-seed-${n}-used`,
      date: demoDate(Math.min(hireYear + 2, 2025), n * 13),
      delta: -1,
      description: 'Consumed in schedule',
    });
  }

  return {
    id: `emp-${n}`,
    idNo: String(n), // ID numbers are whole numbers from 1
    departmentId,
    firstName,
    middleName,
    lastName,
    name,
    position,
    sex,
    dateOfBirth,
    address: ADDRESSES[n % ADDRESSES.length],
    dateHired,
    status,
    statusDate,
    licenseNumber,
    licenseValidUntil,
    statusHistory,
    leaveCredits,
    leaveCreditHistory,
  };
};

export const sampleEmployees = [
  // Accounting
  employee('accounting', 'Ana Reyes', 'Accountant'),
  employee('accounting', 'Ben Cruz', 'Senior Accountant'),
  employee('accounting', 'Carla Santos', 'AP Specialist'),
  employee('accounting', 'Diego Lim', 'AR Specialist'),
  employee('accounting', 'Elena Ramos', 'Payroll Officer'),
  // Offices
  employee('offices', 'Felix Mendoza', 'Office Manager'),
  employee('offices', 'Grace Tan', 'HR Officer'),
  employee('offices', 'Hector Villanueva', 'Admin Assistant'),
  employee('offices', 'Irene Bautista', 'Records Clerk'),
  // Nursing
  employee('nursing', 'Jasmine Alcantara', 'Head Nurse'),
  employee('nursing', 'Kevin Domingo', 'Staff Nurse'),
  employee('nursing', 'Lea Fernandez', 'Staff Nurse'),
  employee('nursing', 'Mark Gonzales', 'Staff Nurse'),
  employee('nursing', 'Nina Herrera', 'Staff Nurse'),
  employee('nursing', 'Oscar Ibarra', 'Staff Nurse'),
  employee('nursing', 'Paula Jimenez', 'Staff Nurse'),
  employee('nursing', 'Rico Katigbak', 'Nurse Aide'),
  // Dietary
  employee('dietary', 'Sofia Lacson', 'Dietitian'),
  employee('dietary', 'Tomas Magno', 'Cook'),
  employee('dietary', 'Uma Natividad', 'Kitchen Aide'),
  employee('dietary', 'Victor Ortega', 'Food Server'),
  // Drivers-with OC
  employee('drivers', 'Wilfredo Pascual', 'Driver'),
  employee('drivers', 'Xander Quizon', 'Driver'),
  employee('drivers', 'Yolanda Rivera', 'Ambulance Driver'),
  employee('drivers', 'Zeny Salazar', 'Dispatcher'),
  // Laboratory
  employee('laboratory', 'Amelia Tolentino', 'Medical Technologist'),
  employee('laboratory', 'Bryan Uy', 'Medical Technologist'),
  employee('laboratory', 'Cathy Valdez', 'Lab Aide'),
  employee('laboratory', 'Dante Wong', 'Phlebotomist'),
  employee('laboratory', 'Evelyn Yap', 'Lab Supervisor'),
];

/* ------------------------------------------------------------------ */
/* Positions                                                           */
/* ------------------------------------------------------------------ */

/**
 * Salary classifications, managed from the Salaries tab in Employee
 * Management — named pay tiers a position is assigned to (see
 * SALARY_CLASS_INFO below), rather than a raw number per position.
 */
export const sampleSalaryClassifications = [
  { id: 'salclass-1', name: 'Minimum Salary', amount: 15000 },
  { id: 'salclass-2', name: 'Skilled Salary', amount: 22000 },
  { id: 'salclass-3', name: 'Senior Salary', amount: 30000 },
  { id: 'salclass-4', name: 'Head Designation Salary', amount: 37000 },
];

/** Which salary classification (by id, from sampleSalaryClassifications above) each title is assigned to. */
const SALARY_CLASS_INFO = {
  Accountant: 'salclass-2',
  'Senior Accountant': 'salclass-3',
  'AP Specialist': 'salclass-2',
  'AR Specialist': 'salclass-2',
  'Payroll Officer': 'salclass-2',
  'Office Manager': 'salclass-4',
  'HR Officer': 'salclass-2',
  'Admin Assistant': 'salclass-1',
  'Records Clerk': 'salclass-1',
  'Head Nurse': 'salclass-4',
  'Staff Nurse': 'salclass-2',
  'Nurse Aide': 'salclass-1',
  Dietitian: 'salclass-3',
  Cook: 'salclass-1',
  'Kitchen Aide': 'salclass-1',
  'Food Server': 'salclass-1',
  Driver: 'salclass-1',
  'Ambulance Driver': 'salclass-2',
  Dispatcher: 'salclass-1',
  'Medical Technologist': 'salclass-2',
  'Lab Aide': 'salclass-1',
  Phlebotomist: 'salclass-2',
  'Lab Supervisor': 'salclass-4',
};

/**
 * The job titles employees can be assigned, managed from the Positions tab
 * in Employee Management. Seeded from the titles already used above, so
 * every existing employee already has a matching position. `suffix` and
 * `requiresLicense` come from LICENSE_INFO above; `departmentId` is copied
 * from the first employee found with that title (every title here belongs
 * to exactly one department); `salaryClassificationId` comes from
 * SALARY_CLASS_INFO above — its amount lives on the classification itself.
 */
let positionNo = 1;
export const samplePositions = [...new Set(sampleEmployees.map((e) => e.position))].map((name) => ({
  id: `pos-${positionNo++}`,
  name,
  suffix: LICENSE_INFO[name]?.suffix ?? '',
  requiresLicense: LICENSE_INFO[name]?.requiresLicense ?? false,
  canSign: false, // nobody can be picked as a signatory until a position is ticked for it
  departmentId: sampleEmployees.find((e) => e.position === name)?.departmentId ?? '',
  salaryClassificationId: SALARY_CLASS_INFO[name] ?? '',
}));

/* ------------------------------------------------------------------ */
/* Status                                                               */
/* ------------------------------------------------------------------ */

/**
 * Employment status, managed from the Status tab in Employee Management.
 * `color` is a Mantine color name, shown as each status's badge color
 * wherever it appears (the employee form, its status timeline, the
 * Employees table) — picked per status from that tab.
 * `includedInScheduling` (default true if unset) — whether an employee with this status can be
 * assigned shifts / shows up in a department's schedule table. `assignablePositionDepartment`
 * (default true if unset) — whether Position and Department are required for this status; a
 * "Trainee" turns both off, since they aren't placed anywhere yet.
 */
export const sampleStatuses = [
  { id: 'status-1', name: 'Active', color: 'green', includedInScheduling: true, assignablePositionDepartment: true },
  { id: 'status-2', name: 'Resigned', color: 'gray', includedInScheduling: false, assignablePositionDepartment: true, endsEmployment: true },
  { id: 'status-3', name: 'Maternity Leave', color: 'yellow', includedInScheduling: true, assignablePositionDepartment: true },
  { id: 'status-4', name: 'Trainee', color: 'blue', includedInScheduling: false, assignablePositionDepartment: false },
];

/* ------------------------------------------------------------------ */
/* Shift codes (based on your sheet)                                   */
/* ------------------------------------------------------------------ */

let rangeNo = 1;
const range = (start, end) => ({ id: `range-${rangeNo++}`, start, end });

let shiftNo = 1;
// `value` is the shift's workload weight (0 = no work, 0.5 = half day, 1 = a full day, 1.5, 2, ...);
// it defaults to a full day and only needs overriding for shifts that are shorter, longer, or
// represent no work at all (a day off, leave, absence, etc.). `period` ('am' | 'day' | 'pm' | 'night' | '')
// defaults to '' (none) — only overridden below for shifts unambiguously in one time of day.
// `isHoliday` and `consumesLeaveCredit` default to false — only overridden below for the codes
// they actually apply to.
const shift = (
  name, code, background, color, group, ranges, departments,
  value = 1, period = '', isHoliday = false, consumesLeaveCredit = false
) => ({
  id: `shift-${shiftNo++}`,
  name,
  code,
  background,
  color,
  group,
  period,
  isHoliday,
  consumesLeaveCredit,
  value,
  ranges,
  departments,
});

const ALL = sampleDepartments.filter((d) => !d.parentId).map((d) => d.id);
const OFFICE = ['accounting', 'offices'];

const RED = '#ff0000';
const BLACK = '#000000';
const WHITE = '#ffffff';
const ORANGE = '#f4b183';
const AQUA = '#99ffcc';
const GRAY = '#bfbfbf';

export const sampleShiftCodes = [
  shift('Morning shift', 'AM', '#c6e0b4', BLACK, 'present', [range('06:00', '14:00'), range('05:00', '13:00')], ALL, 1, 'am'),
  shift('Afternoon shift', 'PM', '#bdd7ee', BLACK, 'present', [range('14:00', '22:00')], ALL, 1, 'pm'),
  shift('Night shift', 'N', '#ffe699', BLACK, 'present', [range('22:00', '06:00')], ALL, 1, 'night'),
  shift('Day shift', 'D', ORANGE, BLACK, 'present', [range('08:00', '17:00'), range('08:00', '16:00')], ALL, 1, 'day'),
  shift('Mid shift', 'MO', '#d9a0dc', BLACK, 'present', [range('07:00', '15:00'), range('09:00', '17:00'), range('10:00', '18:00')], ALL),
  shift('Half-day', 'HD', ORANGE, WHITE, 'present', [], ALL, 0.5),
  shift('Holiday duty', 'HO-D', ORANGE, RED, 'present', [], ALL, 1, '', true),
  shift('Special holiday duty', 'SHO-D', ORANGE, RED, 'present', [], ALL, 1, '', true),
  shift('Day off', 'OFF', WHITE, RED, '', [], ALL, 0),
  shift('Holiday off', 'HO', GRAY, RED, 'incentive', [], ALL, 0, '', true),
  shift('Special holiday', 'SHO', GRAY, RED, 'phyOff', [], ALL, 0, '', true),
  shift('Request off', 'RO', WHITE, RED, 'phyOff', [], ALL, 0),
  shift('Absent', 'AB', RED, BLACK, 'phyOff', [], ALL, 0),
  shift('Quarantine', 'Q', WHITE, BLACK, 'incentive', [], ALL, 0),
  shift('Trainings / seminars', 'TS', WHITE, BLACK, 'incentive', [], ALL, 0),
  shift('Special leaves w/ pay', 'SP', WHITE, BLACK, 'incentive', [], ALL, 0),
  shift('Incentive leave', 'IL', WHITE, BLACK, 'incentive', [], ALL, 0, '', false, true),
  shift('Sick leave', 'SL', WHITE, BLACK, 'incentive', [], ALL, 0, '', false, true),
  shift('Maternity leave', 'ML', WHITE, BLACK, 'incentive', [], ALL, 0),
  shift('Unpaid leave', 'UL', WHITE, '#c55a11', 'unpaid', [], ALL, 0),
  shift('8AM–5PM with on-call', 'D-OC', AQUA, BLACK, 'present', [range('08:00', '17:00')], ['drivers']),
  shift('12 hours day (1.5D)', '12H', GRAY, BLACK, 'present', [range('07:00', '19:00')], [...OFFICE, 'drivers'], 1.5),
  shift('12 hours with on-call', '12-OC', AQUA, BLACK, 'present', [range('07:00', '19:00')], ['drivers'], 1.5),
  shift('Off + on-call', 'OFF-OC', AQUA, RED, 'onCall', [], ['drivers'], 0),
  shift('On-call', 'OC', AQUA, BLACK, 'onCall', [], ['drivers'], 0),
  shift('16H duty', '16H', GRAY, BLACK, 'present', [range('06:00', '22:00')], ['nursing', 'dietary', 'laboratory'], 2),
  shift('Holidays for heads', 'HO-H', '#ffff00', RED, '', [], [...OFFICE, 'nursing', 'dietary', 'laboratory'], 0, '', true),
  shift('11AM–7PM', 'MPM', '#bdd7ee', BLACK, 'present', [range('11:00', '19:00')], ['laboratory']),
  shift('Broken time (diet)', 'BR', '#e2efda', BLACK, 'present', [], ['dietary']),
  shift('10AM–6PM for HDU', 'AM2', '#c6e0b4', BLACK, 'present', [range('10:00', '18:00')], ['nursing']),
  shift('Paid quarantine', 'PQ', '#00b0f0', BLACK, '', [], ALL, 0),
  shift('Suspended', 'SUP', RED, BLACK, 'unpaid', [], [...OFFICE, 'nursing', 'dietary', 'laboratory'], 0),
  shift('12 hours for nurses 7AM–7PM', 'C-12M', '#92d050', '#1f3864', 'present', [range('07:00', '19:00')], ['nursing'], 1.5),
  shift('12 hours for nurses 7PM–7AM', 'C-12N', '#00b050', '#7030a0', 'present', [range('19:00', '07:00')], ['nursing'], 1.5),
  shift('Special off due to blood donation', 'OBD', ORANGE, BLACK, '', [], ALL, 0),
];

/* ------------------------------------------------------------------ */
/* App accounts (Settings > User Management) — separate from           */
/* employees above, which are the hospital staff being scheduled, not  */
/* people who sign in to this app.                                     */
/* ------------------------------------------------------------------ */

/** The roles the app starts with — Admin is built in; the rest can be added, renamed and deleted in Users > Access matrix. */
export const DEFAULT_ROLES = [ADMIN_ROLE, 'Human Resource', 'User'];

/** Seed sign-in accounts for the login page — demo-only credentials, kept in memory like all app data. */
export const sampleUsers = [
  { id: 'user-1', name: 'Admin User', email: 'admin@hofilenahospital.ph', username: 'admin', password: 'admin123', role: ADMIN_ROLE },
  { id: 'user-2', name: 'HR Officer', email: 'hr@hofilenahospital.ph', username: 'hr', password: 'hr12345', role: 'Human Resource' },
  { id: 'user-3', name: 'Regular User', email: 'user@hofilenahospital.ph', username: 'user', password: 'user1234', role: 'User' },
];
