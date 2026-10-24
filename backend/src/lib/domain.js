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

/** A name's suffix (an employee's `nameSuffix`, optional): after the last name, "Juan Dela Cruz Jr.". */
export const NAME_SUFFIXES = ['Jr.', 'Sr.', 'I', 'II', 'III', 'IV', 'V'];

/**
 * `text` as one of NAME_SUFFIXES — capitals and a trailing dot aside ("jr", "JR." → "Jr.", "iii" →
 * "III") — '' for a blank, or null when it isn't one.
 */
export function normalizeNameSuffix(text) {
  const plain = String(text ?? '').trim().replace(/\.$/, '').toLowerCase();
  if (!plain) return '';
  return NAME_SUFFIXES.find((suffix) => suffix.replace(/\.$/, '').toLowerCase() === plain) ?? null;
}

/** "Juan" + "Tan" + "Dela Cruz" + "Jr." → "Juan Tan Dela Cruz Jr." (blanks skipped). */
export const fullName = (firstName, middleName, lastName, nameSuffix) =>
  [firstName, middleName, lastName, nameSuffix].map((part) => (part ?? '').trim()).filter(Boolean).join(' ');

/** Compliance document slots on an employee (employeeUtils.js COMPLIANCE_DOCS). */
export const COMPLIANCE_DOC_KEYS = [
  'coverLetter', 'diploma', 'tor', 'boardCert', 'license', 'trainingCert', 'coePrevEmployment', 'vaxxCard',
  'barangayClearance', 'policeClearance', 'sss', 'philHealth', 'pagIbig', 'tin', 'medicalCert',
];

/** Which "Total" column a shift code counts toward, '' = none (ScheduleTable/scheduleConfig.js COUNT_GROUPS). */
export const SHIFT_GROUPS = ['', 'present', 'phyOff', 'incentive', 'unpaid', 'onCall'];
/** Time of day a shift code represents, '' = none (scheduleConfig.js SHIFT_PERIODS). */
export const SHIFT_PERIODS = ['', 'am', 'day', 'pm', 'night'];

/** Home's cards, each shown to a role only when ticked in the access matrix (view only). */
// homeClockTimes isn't a card: it adds clock-in / clock-out times to Duties today (GET /attendance/clock-times).
export const HOME_SECTIONS = ['homeWeather', 'homeToday', 'homeClockTimes', 'homeHolidays', 'homeBirthdays', 'homePeriod', 'homeTeam', 'homeAttention', 'homeLeaveCredits'];

/** Page keys of the access matrix and the actions each allows (Layout/navConfig.js, Layout/permissions.js). */
export const PAGE_ACTIONS = {
  ...Object.fromEntries(HOME_SECTIONS.map((key) => [key, ['view']])),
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
  doctors: ['view', 'add', 'edit', 'delete'], // Doctors Directory (Add: doctors; Edit: them, their credentials, the warning days)
  holidays: ['view', 'add', 'edit', 'delete'],
  users: ['view', 'add', 'edit', 'delete'],
  settings: ['view', 'edit'],
};

/** Doctors Directory (models/Doctor.js, models/DoctorCredential.js; the frontend's credentialRules.js). */
export const DOCTOR_AFFILIATIONS = ['active', 'pending', 'inactive'];
export const CREDENTIAL_TYPES = ['qualification', 'philhealth', 'prc', 'bls', 'acls'];
export const QUALIFICATION_CATEGORIES = ['board', 'fellowship', 'residency', 'other'];
export const CREDENTIAL_VERIFICATION = ['verified', 'pending'];
/** Default days ahead a credential counts as expiring soon (the directory's setting). */
export const DEFAULT_DOCTOR_WARNING_DAYS = 90;

/** Kinds of holiday (Holidays page): regular, special non-working, special working. */
export const HOLIDAY_TYPES = ['regular', 'specialNonWorking', 'specialWorking'];
/** A position's weekend days that get its weekend shift on a new schedule (Position.weekendDays). */
export const WEEKEND_DAYS = ['sat', 'sun'];

/** A position's designation level (`authorityLevel`), highest first: it orders a new schedule's employees. */
export const AUTHORITY_LEVELS = ['head', 'unitHead', 'level3', 'level2', 'level1'];

/** Print settings choices (ScheduleTable/printUtilsProperties.js). */
export const PAPER_KEYS = ['a4', 'letter', 'folio', 'f4', 'legal'];
export const HEADER_ALIGNS = ['left', 'center', 'right'];
/**
 * A printed schedule has at most MAX_SIGNATORIES signature lines: the ones picked for that schedule
 * (Create Schedule / its Signatories dialog), then the standing ones switched on in Print Settings
 * (the same person on every schedule), then the approver, always last. So each schedule picks
 * MAX_SIGNATORIES - 1 - (standing ones switched on): 4 down to 2.
 */
export const MAX_SIGNATORIES = 5;
/** The approver's line: always last, always this label. */
export const APPROVER_LABEL = 'Approved by:';
export const STANDING_SIGNATORIES = 2;
export const MAX_SIGNATORY_LABEL = 40;

/**
 * A signatory with a blank name: just a position ("position:Head Nurse"), kept in a schedule's or
 * preset's signatoryIds in its place among the people (employee ids), so the labels follow the
 * order. It prints the label and the position under an empty name line (written in by hand), and
 * can be filled in later by picking someone in its place. Mirrored in the frontend's
 * printUtilsProperties.js.
 */
export const BLANK_SIGNATORY_PREFIX = 'position:';

/** The position of a blank signatory entry, or null for a person (an employee id). */
export const blankSignatoryPosition = (entry) =>
  typeof entry === 'string' && entry.startsWith(BLANK_SIGNATORY_PREFIX) ? entry.slice(BLANK_SIGNATORY_PREFIX.length) : null;

export const DEFAULT_PRINT_SETTINGS = {
  headerImage: '',
  headerAlign: 'center',
  headerImageHeight: 25,
  showTitle: true,
  showLegend: true, // the used shift codes, explained under the table
  showSignatoryLabels: true, // "Prepared by:" / "Reviewed by:" / "Approved by:" above the signatures
  signatoryBottom: 22, // one-page printout: mm from the paper's bottom edge to the bottom of the signatories
  showPositions: true, // each employee's position under their name (a schedule can override it)
  showHolidays: true, // the period's holidays: listed in the box at the top, their day headings tinted
  showConfidentialNote: true, // "*confidential* SCHEDULE …" at the bottom left
  showDates: true, // "Date created: …" / "Date updated: …" at the top right
  paper: 'a4',
  // The labels of the lines picked per schedule, in the order they're picked.
  signatoryLabels: ['Prepared by:', 'Reviewed by:', 'Checked by:', 'Noted by:'],
  // Up to two people who sign every schedule while switched on, with their own label: an employee in
  // a position that can sign, or (`custom`) a name and position typed in. Printed after the schedule's
  // own signatories, before the approver.
  standingSignatories: [
    { enabled: false, employeeId: '', label: 'Noted by:', custom: false, name: '', title: '' },
    { enabled: false, employeeId: '', label: 'Recommending approval:', custom: false, name: '', title: '' },
  ],
  // How names print: as entered ('none'), in capitals ('upper') or capitalized word by word ('title');
  // the signatories' and the employees' in the table, each.
  signatoryNameCase: 'none',
  employeeNameCase: 'none',
  // And in which order: "Juan T. Dela Cruz" ('first') or "Dela Cruz, Juan T." ('last'). Names typed in
  // (the approver, a typed-in standing signatory) print as typed.
  signatoryNameFormat: 'first',
  employeeNameFormat: 'first',
  // The last, mandatory signature on every printed schedule ("Approved by:" — not editable).
  approverName: '',
  approverTitle: 'Medical Director',
};

/** The standing signatories switched on with someone chosen. */
export const activeStanding = (print) =>
  (print?.standingSignatories ?? []).filter((s) => s.enabled && (s.custom ? s.name : s.employeeId));
/** How many signatories each schedule picks, given the print settings. */
export const scheduleSignatorySlots = (print) => MAX_SIGNATORIES - 1 - activeStanding(print).length;
export const DEFAULT_BRANDING = { logoImage: '', appName: '' };

/** Usernames are single words (constants/auth.js). */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
export const MIN_PASSWORD_LENGTH = 8;

/** Images stored inline in settings are data URLs; the frontend downsizes them before upload. */
export const MAX_INLINE_IMAGE_CHARS = 7 * 1024 * 1024; // ≈5 MB of image once base64-encoded
