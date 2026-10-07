/**
 * Domain constants the API validates against. Each mirrors a list the frontend already uses —
 * the file noted beside it — so a value one side accepts, the other does too.
 */

/** The built-in role with every privilege (frontend/src/constants/roles.js). */
export const ADMIN_ROLE = 'Admin';
export const DEFAULT_ROLES = [ADMIN_ROLE, 'Human Resource', 'User'];

/** Statuses the scheduling/resignation rules look up by name; never deletable (constants/policy.js). */
export const PROTECTED_STATUS_NAMES = ['Active', 'Resigned'];

// licenseExpiryWarningDays: how many days before a PRC license expires it's flagged "Expires soon".
// The four *Minutes values are the attendance rules for every shift time range (Configuration):
//   lateGraceMinutes       a clock-in later than this after the start is late
//   undertimeGraceMinutes  a clock-out earlier than this before the end is undertime
//   clockInWindowMinutes   a clock-in registers for a range from this long before its start
//   clockOutWindowMinutes  a clock-out still registers for a range until this long after its end
// (the two windows keep punches from being matched to another shift with a close time range).
// attendanceSnackbarSeconds: how long a "… clocked in" snackbar stays on screen.
export const DEFAULT_POLICY = {
  baseLeaveCredits: 2,
  workingDayThresholdPerPeriod: 11,
  licenseExpiryWarningDays: 60,
  lateGraceMinutes: 15,
  undertimeGraceMinutes: 15,
  clockInWindowMinutes: 60,
  clockOutWindowMinutes: 60,
  attendanceSnackbarSeconds: 8,
};

/** Badge colours a status can use (EmployeeManagement/employeeUtils.js STATUS_COLOR_PALETTE). */
export const STATUS_COLORS = ['green', 'blue', 'teal', 'grape', 'orange', 'yellow', 'red', 'pink', 'indigo', 'cyan', 'gray'];

export const SEX_OPTIONS = ['', 'Male', 'Female'];

/** Compliance document slots on an employee (employeeUtils.js COMPLIANCE_DOCS). */
export const COMPLIANCE_DOC_KEYS = [
  'coverLetter', 'diploma', 'tor', 'boardCert', 'license', 'trainingCert', 'coePrevEmployment', 'vaxxCard',
  'barangayClearance', 'policeClearance', 'sss', 'philHealth', 'pagIbig', 'tin', 'medicalCert',
];

/** Which "Total" column a shift code counts toward, '' = none (ScheduleTable/scheduleConfig.js COUNT_GROUPS). */
export const SHIFT_GROUPS = ['', 'present', 'phyOff', 'incentive', 'unpaid', 'onCall'];
/** Time of day a shift code represents, '' = none (scheduleConfig.js SHIFT_PERIODS). */
export const SHIFT_PERIODS = ['', 'am', 'day', 'pm', 'night'];

/** Page keys of the access matrix and the actions each allows (Layout/navConfig.js, Layout/permissions.js). */
export const PAGE_ACTIONS = {
  schedule: ['view', 'add', 'edit', 'delete'],
  print: ['view', 'edit'],
  shiftCodes: ['view', 'add', 'edit', 'delete'],
  employees: ['view', 'add', 'edit', 'delete'],
  attendance: ['view'], // an employee's Attendance & shifts tab, punches and the clock-in snackbar
  departments: ['view', 'add', 'edit', 'delete'],
  positions: ['view', 'add', 'edit', 'delete'],
  salaries: ['view', 'add', 'edit', 'delete'],
  status: ['view', 'add', 'edit', 'delete'],
  employeesConfig: ['view', 'edit'],
  holidays: ['view', 'add', 'edit', 'delete'],
  users: ['view', 'add', 'edit', 'delete'],
  settings: ['view', 'edit'],
};

/** Kinds of holiday (Holidays page): regular, special non-working, special working. */
export const HOLIDAY_TYPES = ['regular', 'specialNonWorking', 'specialWorking'];

/** Print settings choices (ScheduleTable/printUtilsProperties.js). */
export const PAPER_KEYS = ['a4', 'letter', 'folio', 'f4', 'legal'];
export const HEADER_ALIGNS = ['left', 'center', 'right'];
export const DEFAULT_PRINT_SETTINGS = {
  headerImage: '',
  headerAlign: 'center',
  headerImageHeight: 25,
  showTitle: true,
  showLegend: true, // the used shift codes, explained under the table
  showSignatoryLabels: true, // "Prepared by:" / "Reviewed by:" / "Approved by:" above the signatures
  paper: 'a4',
  // The third, mandatory signature on every printed schedule ("Approved by:").
  approverName: '',
  approverTitle: 'Medical Director',
};
export const DEFAULT_BRANDING = { logoImage: '', appName: '' };

/** Usernames are single words (constants/auth.js). */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
export const MIN_PASSWORD_LENGTH = 8;

/** Images stored inline in settings are data URLs; the frontend downsizes them before upload. */
export const MAX_INLINE_IMAGE_CHARS = 7 * 1024 * 1024; // ≈5 MB of image once base64-encoded
