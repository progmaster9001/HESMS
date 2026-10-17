/* ---------- defaults & color swatches (taken from the sheet) ---------- */

export const DEFAULT_BACKGROUND = '#ffffff';
export const DEFAULT_FONT_COLOR = '#000000';

export const BACKGROUND_SWATCHES = [
  '#c6e0b4', '#bdd7ee', '#ffe699', '#f4b183', '#d9a0dc', '#bfbfbf', '#ff0000',
  '#99ffcc', '#00b0f0', '#ffff00', '#92d050', '#00b050', '#ffffff', '#000000',
];

export const FONT_SWATCHES = [
  '#000000', '#ffffff', '#ff0000', '#c55a11', '#0070c0', '#00b050', '#7030a0', '#1f3864',
];

/* ---------- ids & blank objects ---------- */

export const cx = (...names) => names.filter(Boolean).join(' ');

let counter = 0;
export const createId = () => `id-${Date.now().toString(36)}-${counter++}`;

/**
 * A time range row. Times are 'HH:mm' strings (what <input type="time"> uses). `departmentIds`:
 * the departments it's the time for (a main department covers its sub-departments); [] = all.
 */
export const makeRange = (start = '', end = '') => ({ id: createId(), start, end, departmentIds: [] });

export const DEFAULT_SHIFT_VALUE = 1;

export const newShiftDraft = () => ({
  id: createId(),
  name: '',
  code: '',
  background: DEFAULT_BACKGROUND,
  color: DEFAULT_FONT_COLOR,
  groups: [], // the schedule Total columns this code counts toward (none = not counted)
  period: '', // time of day this shift represents: 'am' | 'day' | 'pm' | 'night' | '' (none)
  isHoliday: false, // whether this code represents a holiday (duty on one, or the holiday off)
  consumesLeaveCredit: false, // whether being assigned this code deducts one of the employee's leave credits
  departmentIds: [], // everyone in these departments (and their sub-departments) can be given it, without picking it on their Shifts list
  value: DEFAULT_SHIFT_VALUE, // workload weight: 0.5, 1, 1.5, 2, ...
  ranges: [],
});

/** The Total columns a code counts toward (`group`: one, as older data has it). */
export const shiftGroups = (shift) => shift?.groups ?? (shift?.group ? [shift.group] : []);

/** Whether `shift` counts toward any of `groups`. */
export const inAnyGroup = (shift, groups) => shiftGroups(shift).some((group) => groups.includes(group));

/** Whether `range` is a time for `departmentId` or the main department it's under (or for all). */
export function rangeIsFor(range, departmentId, departments = []) {
  const ids = range.departmentIds ?? [];
  if (ids.length === 0) return true;
  const parentId = departments.find((d) => d.id === departmentId)?.parentId;
  return [departmentId, parentId].some((id) => id && ids.includes(id));
}

/** `shift`'s times for someone in `departmentId`: the ones for it, or all of them when none are. */
export function rangesForDepartment(shift, departmentId, departments = []) {
  const all = shift?.ranges ?? [];
  const own = all.filter((range) => rangeIsFor(range, departmentId, departments));
  return own.length ? own : all;
}

/**
 * The times a schedule of `departmentId` lists for `shift` in its legends: the ones for every
 * department, for it, for the main department it's under, or for one of its sub-departments — or,
 * for a schedule of several of its sub-departments (`subDepartmentIds`), for one of those.
 */
export function scheduleRanges(shift, departmentId, departments = [], subDepartmentIds = []) {
  const all = shift?.ranges ?? [];
  if (!departmentId) return all;
  const related = new Set(
    subDepartmentIds.length
      ? [departmentId, ...subDepartmentIds]
      : [departmentId, departments.find((d) => d.id === departmentId)?.parentId, ...departments.filter((d) => d.parentId === departmentId).map((d) => d.id)].filter(Boolean)
  );
  return all.filter((range) => !(range.departmentIds ?? []).length || range.departmentIds.some((id) => related.has(id)));
}

/**
 * The department `shift` is for that covers `departmentId` — that department itself, or the main
 * department it's under (Shift Codes' "Departments") — or null.
 */
export function shiftCodeDepartment(shift, departmentId, departments = []) {
  const ids = shift?.departmentIds ?? [];
  if (!departmentId || ids.length === 0) return null;
  const own = departments.find((d) => d.id === departmentId);
  if (ids.includes(departmentId)) return own ?? { id: departmentId, name: '' };
  return own?.parentId && ids.includes(own.parentId) ? departments.find((d) => d.id === own.parentId) ?? null : null;
}

/**
 * Whether `employee` can be given `shift` in a schedule: it's one of their Shifts, or it's for their
 * department (or its main department). `departments` (all of them) says which is under which.
 */
export const employeeHasShiftCode = (employee, shift, departments = []) =>
  Boolean(shiftCodeDepartment(shift, employee?.departmentId, departments)) || (employee?.shiftCodeIds ?? []).includes(shift?.id);

/* ---------- time formatting ---------- */

/** '06:00' -> '6AM', '17:30' -> '5:30PM' (same style as the sheet). */
export function formatTime(value) {
  if (!value) return '';
  const [h, m] = value.split(':').map(Number);
  const hour = h % 12 || 12;
  const minutes = m ? `:${String(m).padStart(2, '0')}` : '';
  return `${hour}${minutes}${h >= 12 ? 'PM' : 'AM'}`;
}

export const formatRange = (range) => `${formatTime(range.start)}–${formatTime(range.end)}`;

const toMinutes = (time) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

/** Length of a range in hours. Overnight ranges (10PM–6AM) wrap past midnight. */
export function rangeDuration(range) {
  let diff = toMinutes(range.end) - toMinutes(range.start);
  if (diff <= 0) diff += 24 * 60;
  return diff / 60;
}

export const formatDuration = (hours) => `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;

/* ---------- validation ---------- */

/** Returns { name?, code?, ranges: { [rangeId]: message } }. Fully empty range rows are ignored. */
export function validateShift(draft, existingShifts) {
  const errors = { ranges: {} };
  const code = draft.code.trim();

  if (!draft.name.trim()) errors.name = 'Enter a shift name';

  if (!code) errors.code = 'Enter a code';
  else if (/\s/.test(code)) errors.code = 'No spaces allowed';
  else if (existingShifts.some((s) => s.id !== draft.id && s.code.toLowerCase() === code.toLowerCase())) {
    errors.code = 'Code already in use';
  }

  for (const range of draft.ranges) {
    if (!range.start && !range.end) continue;
    if (!range.start || !range.end) errors.ranges[range.id] = 'Set both a start and an end time';
    else if (range.start === range.end) errors.ranges[range.id] = "Start and end can't be the same";
  }

  return errors;
}

export const hasErrors = (errors) =>
  Boolean(errors.name || errors.code || Object.keys(errors.ranges).length);

export const cleanRanges = (ranges) => ranges.filter((r) => r.start || r.end);
