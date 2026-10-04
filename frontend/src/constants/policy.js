/** Paid leave credits a Regular employee accrues per year, until changed from Configuration. */
export const DEFAULT_BASE_LEAVE_CREDITS = 2;

/** How many days before a PRC license expires it's flagged "Expires soon", until changed from Configuration. */
export const DEFAULT_LICENSE_EXPIRY_WARNING_DAYS = 60;

/**
 * Attendance rules for every shift time range, in minutes, until changed from Configuration: a
 * clock-in is late this long after the start, a clock-out is undertime this long before the end,
 * and punches register for a range from clockIn… before its start until clockOut… after its end.
 */
export const DEFAULT_ATTENDANCE_RULES = {
  lateGraceMinutes: 15,
  undertimeGraceMinutes: 15,
  clockInWindowMinutes: 60,
  clockOutWindowMinutes: 60,
};

/** How long a "… clocked in" snackbar stays on screen, until changed from Configuration. */
export const DEFAULT_ATTENDANCE_SNACKBAR_SECONDS = 8;

/** Max working days allowed in one schedule period before an employee is flagged as overtime, until changed from Configuration. */
export const DEFAULT_WORKING_DAY_THRESHOLD_PER_PERIOD = 11;

/**
 * Statuses the scheduling and resignation rules look up by name (isStatusSchedulable, the
 * resignation lock) — so they can never be deleted.
 */
export const PROTECTED_STATUS_NAMES = ['Active', 'Resigned'];
