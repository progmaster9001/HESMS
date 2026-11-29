/**
 * Layout rules for the schedule. Shift codes themselves (names, colors, departments)
 * now come from the shared shift code data, not from here.
 */

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * The groups a shift code can "count toward". Each code picks one in the
 * Shift Code Manager (its `group` field); '' means "not counted".
 */
export const COUNT_GROUPS = [
  { value: 'present', label: 'Phy. Pres' },
  { value: 'phyOff', label: 'Phy. OFF' },
  { value: 'incentive', label: 'Incen.' },
  { value: 'unpaid', label: 'Unpaid Leave' },
  { value: 'onCall', label: 'On Call Duty' },
];

/**
 * Which time of day a shift code represents — independent of its `group` (which is about
 * present/phyOff/etc., not when the shift happens). Each code picks one in the Shift Code
 * Manager (its `period` field); '' means "none" (no fixed time of day, e.g. a day off or an
 * ambiguous multi-period duty). Used to count AM/Day/PM/Night shifts by tag instead of matching
 * specific code strings, so any code — not just ones literally named AM/PM/N — can count.
 */
export const SHIFT_PERIODS = [
  { value: 'am', label: 'Morning' },
  { value: 'day', label: 'Day' },
  { value: 'pm', label: 'PM' },
  { value: 'night', label: 'Night' },
];

/**
 * The colored "Total" columns on the right. A column counts every day whose
 * shift code belongs to one of its `groups`. When `showCodes` is true the header
 * lists the department's codes in those groups, e.g. "Phy. OFF (SHO, RO, AB)".
 * `textColor` (optional) colors the numbers, like the red column in the sheet.
 * `weighted` (optional) sums each day's shift `value` (0.5, 1, 1.5, 2, ...) instead
 * of counting every matching day as 1 — used for Phy. Pres, since a half-day and a
 * 16-hour duty shouldn't count the same as one regular day.
 */
export const TOTAL_COLUMNS = [
  { key: 'present', label: 'Phy. Pres', groups: ['present'], color: 'green', weighted: true },
  { key: 'phyOff', label: 'Phy. OFF', groups: ['phyOff'], showCodes: true, color: 'red', textColor: 'red' },
  { key: 'incentive', label: 'Incen.', groups: ['incentive'], showCodes: true, color: 'yellow', weighted: true},
  { key: 'unpaid', label: 'Unpaid Leave', groups: ['unpaid'], color: 'gray' },
  { key: 'onCall', label: 'On Call Duty', groups: ['onCall'], color: 'grape', weighted: true },
  {
    key: 'workDays',
    label: 'Total Working Days',
    groups: ['present', 'incentive', 'onCall'],
    color: 'orange',
    weighted: true
  },
];

/**
 * Summary rows at the bottom. A row matches every code tagged with one of its `periods`,
 * every code in its `groups`, or (least preferred — kept only for one-off exceptions) a
 * specific list of `codes`. `showColumnTotals` also fills the colored columns.
 */
export const FOOTER_ROWS = [
  { key: 'day', label: 'Total Day Shift', periods: ['day'] },
  { key: 'am', label: 'Total AM Shift', periods: ['am'] },
  { key: 'pm', label: 'Total PM Shift', periods: ['pm'] },
  { key: 'night', label: 'Total Night Shift', periods: ['night'] },
  { key: 'manpower', label: 'Total manpower of the day', groups: ['present'], showColumnTotals: true },
];

/**
 * Year choices for the schedule's Year dropdown: 5 years back through 1 year ahead of the
 * current year (so next year's schedules can be prepared ahead of time).
 * `anchorYear` lets tests / stories pin "today" instead of using the real clock.
 */
export function buildYearOptions(anchorYear = new Date().getFullYear()) {
  const years = Array.from({ length: 7 }, (_, i) => anchorYear - 5 + i);
  return years.map((year) => ({ value: year, label: String(year) }));
}
