/** Paid leave credits a Regular employee accrues per year, until changed from Configuration. */
export const DEFAULT_BASE_LEAVE_CREDITS = 2;

/** How many days before a PRC license expires it's flagged "Expires soon", until changed from Configuration. */
export const DEFAULT_LICENSE_EXPIRY_WARNING_DAYS = 60;

/** Max working days allowed in one schedule period before an employee is flagged as overtime, until changed from Configuration. */
export const DEFAULT_WORKING_DAY_THRESHOLD_PER_PERIOD = 11;

/**
 * Statuses the scheduling and resignation rules look up by name (isStatusSchedulable, the
 * resignation lock) — so they can never be deleted.
 */
export const PROTECTED_STATUS_NAMES = ['Active', 'Resigned'];
