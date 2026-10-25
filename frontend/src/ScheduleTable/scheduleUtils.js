import { nameWithMiddleInitial } from '../EmployeeManagement/employeeUtils';
import { employeeHasShiftCode, inAnyGroup, scheduleRanges } from '../ShiftCodeManager/shiftCodeUtils';
import { FOOTER_ROWS, MONTHS, TOTAL_COLUMNS } from './scheduleConfig';
import { activeStanding, approverSignatory, blankSignatoryPosition, caseText, printName, scheduleSignatorySlots, signatoryLabel } from './printUtilsProperties';

/* ---------- small helpers ---------- */

export const cx = (...names) => names.filter(Boolean).join(' ');

/** Which outer edge of the days a day column has (useDayResize's handles): 'start', 'end' or none. */
export const dayEdge = (index, dayCount) => (index === 0 ? 'start' : index === dayCount - 1 ? 'end' : undefined);

/** Zero is shown as a bullet, like the template. */
export const formatCount = (n) => (n === 0 ? '•' : n);

/** Sets --tone (the dot) and --tone-soft (the header and cell wash: its palest shade, the table being always light), which tint a Total column. */
/** A total column's place from the right, for pinning it there (--right-i: 0 is the last). */
export const pinRight = (index, count) => ({ '--right-i': count - 1 - index });

export const toneVars = (color) => ({ '--tone': `var(--mantine-color-${color}-6)`, '--tone-soft': `var(--mantine-color-${color}-0)` });

/**
 * The department ids a schedule (or preset) for `departmentId` covers: just itself for a
 * sub-department, but a main department also covers all of its sub-departments ("whole department").
 */
export const departmentScopeIds = (departments, departmentId) => [
  departmentId,
  ...departments.filter((d) => d.parentId === departmentId).map((d) => d.id),
];

/**
 * What a schedule/preset was picked for, as DepartmentPicker holds it: its sub-departments when it
 * names several (`subDepartmentIds`), else its one department.
 */
export const pickedDepartmentIds = (record) =>
  record?.subDepartmentIds?.length ? record.subDepartmentIds : record?.departmentId ? [record.departmentId] : [];

/** The department ids a schedule/preset covers: its sub-departments, or its department's scope. */
export const coveredDepartmentIds = (departments, record) =>
  record?.subDepartmentIds?.length ? record.subDepartmentIds : record?.departmentId ? departmentScopeIds(departments, record.departmentId) : [];

/**
 * Whether `employee` can be on a schedule/preset covering `scopeIds`: in one of those departments,
 * or set to be scheduled in one (their form's Scheduling departments — the API's schedulableMembers).
 */
export const inScheduleScope = (employee, scopeIds) =>
  scopeIds.includes(employee.departmentId) || (employee.scheduleDepartmentIds ?? []).some((id) => scopeIds.includes(id));

/** DepartmentPicker's ids as the API takes them: { departmentId, subDepartmentIds }. */
export function departmentFields(departments, ids) {
  if (ids.length <= 1) return { departmentId: ids[0] ?? null, subDepartmentIds: [] };
  return { departmentId: departments.find((d) => d.id === ids[0])?.parentId ?? null, subDepartmentIds: ids };
}

/** Names of the departments picked: "Nursing", or several sub-departments' "ICU, ER". */
export const pickedDepartmentsName = (departments, ids) =>
  ids
    .map((id) => departments.find((d) => d.id === id)?.name)
    .filter(Boolean)
    .join(', ');

/** A schedule's/preset's department as shown: "Nursing", "ICU", or "Nursing: ICU, ER". */
export function departmentLabel(departments, record) {
  const name = departments.find((d) => d.id === record?.departmentId)?.name;
  if (!record?.subDepartmentIds?.length) return name;
  return `${name ?? 'Department'}: ${pickedDepartmentsName(departments, record.subDepartmentIds)}`;
}

/* ---------- people ---------- */

const AVATAR_COLORS = ['teal', 'indigo', 'grape', 'orange', 'cyan', 'pink', 'lime', 'violet', 'blue', 'red'];

/** 'Ana Reyes' -> 'AR' */
export function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** Same name -> same color, so avatars stay stable between renders. */
export function avatarColor(name = '') {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/**
 * The position `employee` held as of `dateKey` ('YYYY-MM-DD'), reconstructed from their
 * position/department change log. Callers pass the *last* day of whatever stretch they're
 * labeling (a schedule row, a print sheet), not the first — a transfer recorded partway through a
 * period should still flip the whole period over to the new position, not just part of it. Only a
 * period that ends entirely before the transfer stays showing the old one. Falls back to their
 * current position when there's no history, or none of it reaches back that far.
 */
export function positionAsOf(employee, dateKey) {
  for (const entry of employee.positionHistory ?? []) {
    if (entry.date > dateKey) return entry.fromPosition || employee.position;
  }
  return employee.position;
}

/* ---------- shift code helpers ---------- */

/** { AM: {...shift}, PM: {...} } for quick lookups by code. */
export const indexByCode = (shiftCodes) => Object.fromEntries(shiftCodes.map((s) => [s.code, s]));

/** Codes (in list order) that count toward a Total column. */
export const getColumnCodes = (col, shiftCodes) =>
  shiftCodes.filter((s) => inAnyGroup(s, col.groups)).map((s) => s.code);

/** Header text for a Total column, e.g. "Phy. OFF (SHO, RO, AB)". */
export const headerText = (col, codes = []) =>
  col.showCodes && codes.length ? `${col.label} (${codes.join(', ')})` : col.label;

/* ---------- dates ---------- */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');

export const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
export const toDateKey = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;

/** Period 1 = days 1-15, period 2 = day 16 to the last day of the month. */
export function getPeriodRange(year, month, period) {
  return period === 2
    ? { start: 16, end: getDaysInMonth(year, month) }
    : { start: 1, end: 15 };
}

/** Builds the visible day columns for the selected period. */
export function buildDays(year, month, period) {
  const { start, end } = getPeriodRange(year, month, period);
  const now = new Date();
  const todayKey = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());

  return Array.from({ length: end - start + 1 }, (_, i) => {
    const day = start + i;
    const weekday = new Date(year, month, day).getDay();
    const key = toDateKey(year, month, day);
    return {
      day,
      key,
      label: String(day),
      weekday: WEEKDAYS[weekday],
      isWeekend: weekday === 0 || weekday === 6,
      isToday: key === todayKey,
    };
  });
}

/* ---------- totals ---------- */

/**
 * One employee's shifts ({ dateKey: code }) -> value for every colored "Total" column. A
 * `weighted` column (Phy. Pres) sums each day's shift `value` instead of counting it as 1.
 */
export function computeRowTotals(employeeShifts, days, shiftByCode) {
  const totals = Object.fromEntries(TOTAL_COLUMNS.map((col) => [col.key, 0]));

  for (const d of days) {
    const shift = shiftByCode[employeeShifts[d.key]];
    if (!shift) continue;
    for (const col of TOTAL_COLUMNS) {
      if (!inAnyGroup(shift, col.groups)) continue;
      totals[col.key] += col.weighted ? (shift.value ?? 1) : 1;
    }
  }

  return totals;
}

const matchesFooterRow = (row, code, shiftByCode) => {
  if (!code) return false;
  const shift = shiftByCode[code];
  if (row.periods) return row.periods.includes(shift?.period);
  if (row.codes) return row.codes.includes(code);
  return inAnyGroup(shift, row.groups);
};

/** For each footer row: one count per visible day. `shifts` is { employeeId: { dateKey: code } }. */
export function computeFooterTotals(employees, shifts, days, shiftByCode) {
  return Object.fromEntries(
    FOOTER_ROWS.map((row) => [
      row.key,
      days.map((d) => employees.filter((e) => matchesFooterRow(row, shifts[e.id]?.[d.key], shiftByCode)).length),
    ])
  );
}

/** Sum of every colored column across all employees. */
export function computeColumnTotals(employees, rowTotals) {
  return Object.fromEntries(
    TOTAL_COLUMNS.map((col) => [
      col.key,
      employees.reduce((total, e) => total + (rowTotals[e.id]?.[col.key] ?? 0), 0),
    ])
  );
}

/* ---------- schedule browser ---------- */

/** True if any of the given employees has a non-empty shift code on any date within the period's range. */
export function periodHasShifts(employeeIds, shifts, year, month, period) {
  const { start, end } = getPeriodRange(year, month, period);
  for (const employeeId of employeeIds) {
    const employeeShifts = shifts[employeeId];
    if (!employeeShifts) continue;
    for (let day = start; day <= end; day++) {
      if (employeeShifts[toDateKey(year, month, day)]) return true;
    }
  }
  return false;
}

/**
 * Every schedule record for this period (any department) — there can be several, even for the
 * same department (e.g. a "Day Crew" and a "Night Crew" both covering Nursing's 1–15 period),
 * each with its own independent roster. Deliberately not scoped to one department: a "whole
 * department" schedule (e.g. Nursing) also rosters its sub-departments' staff (ICU, ER…), so
 * someone's double-booking has to be checked against every schedule that period, not just ones
 * filed under their own department. Order is whatever `schedules` iterates in (creation order).
 */
export function schedulesForPeriod(schedules, year, month, period) {
  return Object.values(schedules).filter((s) => s.year === year && s.month === month && s.period === period);
}

/**
 * The one schedule (if any) for this period that already has `employeeId` in its roster — used
 * to tag a candidate in CreateScheduleForm as already spoken for, and by whom.
 */
export function scheduleContaining(schedules, year, month, period, employeeId) {
  return schedulesForPeriod(schedules, year, month, period).find((s) => s.employeeIds.includes(employeeId));
}

/**
 * Every employee id already claimed by some schedule this period — the pool a *new* schedule's
 * candidates must exclude, so nobody ends up double-booked across two concurrent schedules.
 */
export function assignedElsewhereIds(schedules, year, month, period) {
  const ids = new Set();
  schedulesForPeriod(schedules, year, month, period).forEach((s) => s.employeeIds.forEach((id) => ids.add(id)));
  return ids;
}

/**
 * Rows for one period of the schedule browser: one per schedule record created for that period,
 * whether or not it has any shifts assigned yet (a freshly created, still-empty schedule shows
 * zeroes). Each row aggregates the same numbers its own table shows (AM/PM/Night shift counts, plus the colored Total columns —
 * Phy. Pres, Phy. OFF, Incentive, Unpaid Leave, On Call Duty, Total Working Days), summed across
 * every employee in that schedule's own roster and every day in the period.
 */
/**
 * The weekend shifts an employee starts with on a schedule (`days`, buildDays): their position's
 * weekend shift (Employee Management › Positions) on its weekend days — when it's one of their own
 * shift codes or one for their department — as { 'YYYY-MM-DD': code }. Matches what the API fills in
 * when a schedule is made.
 */
export function weekendShiftsFor(employee, positions = [], shiftCodes = [], days = [], departments = []) {
  const position = positions.find((p) => p.name === employee.position);
  const codeId = position?.weekendShiftCodeId;
  if (!codeId || !(position.weekendDays?.length > 0)) return {};
  const shift = shiftCodes.find((s) => s.id === codeId);
  if (!shift || !employeeHasShiftCode(employee, shift, departments)) return {};
  const { code } = shift;
  const wanted = new Set(position.weekendDays.map((d) => (d === 'sat' ? 6 : 0)));
  return Object.fromEntries(
    days.filter((day) => wanted.has(new Date(`${day.key}T00:00:00`).getDay())).map((day) => [day.key, code])
  );
}

const AUTHORITY_RANK = { head: 0, unitHead: 1, level3: 2, level2: 3, level1: 4 };

/**
 * `employees` by their position's designation level (`authorityLevel`: Head, Unit Head, Level III, Level II,
 * then Level I), then by department (in `departments`' order, a main department before its
 * sub-departments), then by position (in `positions`' order, as the Positions page lists them), then
 * by ID number.
 */
export function byAuthority(employees, positions = [], departments = []) {
  const levelOf = new Map(positions.map((p) => [p.name, AUTHORITY_RANK[p.authorityLevel] ?? AUTHORITY_RANK.level1]));
  const level = (e) => levelOf.get(e.position) ?? AUTHORITY_RANK.level1;
  const departmentOrder = new Map(departments.map((d, i) => [d.id, i]));
  const department = (e) => departmentOrder.get(e.departmentId) ?? Infinity;
  const positionOrder = new Map(positions.map((p, i) => [p.name, i]));
  const position = (e) => positionOrder.get(e.position) ?? Infinity;
  return [...employees].sort(
    (a, b) =>
      level(a) - level(b) ||
      department(a) - department(b) ||
      position(a) - position(b) ||
      String(a.idNo ?? '').localeCompare(String(b.idNo ?? ''), undefined, { numeric: true })
  );
}

/** A schedule's employees in its roster's order (`ids`), leaving out anyone not in `allEmployees`. */
export function rosterEmployees(allEmployees, ids) {
  const byId = new Map(allEmployees.map((e) => [e.id, e]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export function buildPeriodScheduleRows(schedules, departments, employees, shifts, shiftCodes, year, month, period) {
  const shiftByCode = indexByCode(shiftCodes);
  const days = buildDays(year, month, period);
  const sum = (values) => values.reduce((total, n) => total + n, 0);

  return Object.values(schedules)
    .filter((s) => s.year === year && s.month === month && s.period === period)
    .map((schedule) => {
      const scheduleEmployees = rosterEmployees(employees, schedule.employeeIds);
      if (scheduleEmployees.length === 0) return null;

      const rowTotals = Object.fromEntries(
        scheduleEmployees.map((e) => [e.id, computeRowTotals(shifts[e.id] ?? {}, days, shiftByCode)])
      );
      const footerTotals = computeFooterTotals(scheduleEmployees, shifts, days, shiftByCode);
      // Days with no shift yet, one per person per day, and how many people have any.
      const blanks = scheduleEmployees.map((e) => days.filter((d) => !shifts[e.id]?.[d.key]).length);

      return {
        schedule,
        department: departments.find((d) => d.id === schedule.departmentId),
        employeeCount: scheduleEmployees.length,
        blankDays: sum(blanks),
        peopleWithBlanks: blanks.filter(Boolean).length,
        dayCount: days.length,
        day: sum(footerTotals.day),
        am: sum(footerTotals.am),
        pm: sum(footerTotals.pm),
        night: sum(footerTotals.night),
        ...computeColumnTotals(scheduleEmployees, rowTotals),
      };
    })
    .filter(Boolean);
}

/** The suffix (e.g. "RN") of the position called `positionName`, or '' when it has none. */
export const suffixOf = (positions, positionName) => positions.find((p) => p.name === positionName)?.suffix ?? '';

/** "Jasmine Alcantara, RN" — the name followed by its suffix, or just the name when there isn't one. */
export const withSuffix = (name, suffix) => (suffix ? `${name}, ${suffix}` : name);

/**
 * An employee's name as Print Settings has it print (without a position suffix): in `format` order —
 * "Juan T. Dela Cruz Jr." ('first') or "Dela Cruz, Juan T. Jr." ('last') — in `nameCase` (see
 * caseText). A name suffix (Jr., III…) comes last either way.
 */
export function printedName(employee, format = 'first', nameCase = 'none') {
  const first = employee?.firstName?.trim();
  const last = employee?.lastName?.trim();
  let name = nameWithMiddleInitial(employee);
  if (format === 'last' && first && last) {
    const middle = employee.middleName?.trim();
    name = `${last}, ${[first, middle ? `${middle[0].toUpperCase()}.` : '', employee.nameSuffix?.trim()].filter(Boolean).join(' ')}`;
  }
  return caseText(name, nameCase);
}

/**
 * The total rows to show under a schedule (on screen and on paper): the shift rows (Day, AM, PM,
 * Night) that have something in them — but none when only one does, since it would just repeat the
 * manpower row — then the manpower row, always.
 */
export function visibleFooterRows(footerTotals) {
  const hasValue = (row) => (footerTotals[row.key] ?? []).some((value) => Number(value) > 0);
  const shiftRows = FOOTER_ROWS.filter((row) => !row.showColumnTotals && hasValue(row));
  return [...(shiftRows.length > 1 ? shiftRows : []), ...FOOTER_ROWS.filter((row) => row.showColumnTotals)];
}

/** Whether this employee's (current) position is marked as one whose holders can be picked as a signatory. */
export const isSignatoryEligible = (positions, employee) =>
  Boolean(positions.find((p) => p.name === employee.position)?.canSign);

/** One signature line for an employee: their name (middle initial, position's suffix) and position as of `asOfDateKey`. */
function signatoryLine(employee, label, asOfDateKey, positions, printSettings, id = employee.id) {
  const title = positionAsOf(employee, asOfDateKey) || employee.position || '';
  const name = printedName(employee, printSettings?.signatoryNameFormat, printSettings?.signatoryNameCase);
  return { id, label, name: withSuffix(name, suffixOf(positions, title)), title };
}

/**
 * Print Settings' standing signatories that are switched on, as signature lines: a typed-in one as
 * typed, an employee as of `asOfDateKey` (anyone since deleted is left out).
 */
export function standingSignatoryLines(employees, asOfDateKey, positions = [], printSettings) {
  return activeStanding(printSettings)
    .map((standing, i) => {
      if (standing.custom) {
        return { id: `standing-${i}`, label: standing.label, name: printName(standing.name, printSettings?.signatoryNameCase), title: standing.title ?? '' };
      }
      const employee = employees.find((e) => e.id === standing.employeeId);
      return employee ? signatoryLine(employee, standing.label, asOfDateKey, positions, printSettings, `standing-${i}`) : null;
    })
    .filter(Boolean);
}

/**
 * The signature lines to print for a schedule (at most five — see printUtilsProperties.js): the
 * employees chosen for it — by id, in order, skipping anyone since deleted or who's a standing
 * signatory, and as many as the lines left — labelled in order, then the standing signatories
 * switched on in Print Settings, then the approver. Names and positions are as of `asOfDateKey`
 * (the name followed by that position's suffix, e.g. "Jasmine Alcantara, RN").
 */
/**
 * How each employee shows on a schedule: their row as kept on it (`employeeLines` — ID, name as
 * shown and as printed, position; see the API's lib/scheduleLines.js), so later changes to them or
 * Print Settings don't change it — or, for anyone not kept on it yet (just added, not saved), as of
 * now. Returns (employee) => { idNo, name, printName, position }.
 */
export function rosterLineOf(employeeLines = [], asOfDateKey, positions = [], printSettings) {
  const kept = new Map(employeeLines.map((line) => [line.employeeId, line]));
  return (employee) => {
    const line = kept.get(employee.id);
    if (line) return line;
    const position = positionAsOf(employee, asOfDateKey) || '';
    const suffix = suffixOf(positions, position);
    return {
      idNo: employee.idNo,
      name: withSuffix(nameWithMiddleInitial(employee), suffix),
      printName: withSuffix(printedName(employee, printSettings?.employeeNameFormat, printSettings?.employeeNameCase), suffix),
      position,
    };
  };
}

/**
 * The signature lines a schedule prints: the ones kept on it when it was made (or its Signatories
 * last saved — see the API's lib/scheduleLines.js), so later changes to names, positions or Print
 * Settings don't change it; worked out as of now (buildSignatories) only for a schedule without them.
 */
export function scheduleSignatories(record, employees, asOfDateKey, positions = [], printSettings) {
  if (record?.signatories?.length) return record.signatories.map((line, i) => ({ id: `line-${i}`, ...line }));
  return buildSignatories(employees, record?.signatoryIds, asOfDateKey, positions, printSettings);
}

export function buildSignatories(employees, signatoryIds = [], asOfDateKey, positions = [], printSettings) {
  const standingIds = new Set(activeStanding(printSettings).filter((s) => !s.custom).map((s) => s.employeeId));
  // People, and blank-name signatories (an empty name line over the position).
  const chosen = signatoryIds
    .filter((id) => !standingIds.has(id))
    .map((id) => {
      const position = blankSignatoryPosition(id);
      return position !== null ? { blank: position, id } : employees.find((e) => e.id === id);
    })
    .filter(Boolean)
    .slice(0, scheduleSignatorySlots(printSettings))
    .map((entry, index) =>
      entry.blank !== undefined
        ? { id: `blank-${index}`, label: signatoryLabel(printSettings, index), name: '', title: entry.blank }
        : signatoryLine(entry, signatoryLabel(printSettings, index), asOfDateKey, positions, printSettings)
    );
  return [...chosen, ...standingSignatoryLines(employees, asOfDateKey, positions, printSettings), approverSignatory(printSettings)];
}

/**
 * The same "schedule view" shape useSchedule.js builds for one schedule record — a pure function
 * of explicit inputs rather than the URL, so it can be computed (e.g. for printing) without
 * navigating to the table first. See useSchedule.js for the stateful version of this (adds
 * URL-param reading and the draft/save workflow on top). `employees` is scoped to exactly
 * `schedule.employeeIds` — there's no department-match fallback; a schedule's roster is always
 * whoever was explicitly chosen for it when it was created (see CreateScheduleForm.jsx), in the
 * roster's order (which can be rearranged on the schedule's page).
 */
export function buildScheduleView({ schedule, departments, employees: allEmployees, shiftCodes, shifts }) {
  // Named as shown ("Nursing: ICU, ER" for several of its sub-departments).
  const found = departments.find((d) => d.id === schedule.departmentId);
  const department = found && { ...found, name: departmentLabel(departments, schedule) };
  const employees = rosterEmployees(allEmployees, schedule.employeeIds);
  const { year, month, period } = schedule;
  const shiftByCode = indexByCode(shiftCodes);
  // Each employee is offered only the shift codes assigned to them (the Shifts button on their
  // employee form) and the ones for their department. The Total column headers list the codes anyone
  // on this roster can have.
  const shiftCodesByEmployee = Object.fromEntries(
    employees.map((e) => [e.id, shiftCodes.filter((s) => employeeHasShiftCode(e, s, departments))])
  );
  const rosterCodeIds = new Set(Object.values(shiftCodesByEmployee).flatMap((codes) => codes.map((s) => s.id)));
  const rosterShiftCodes = shiftCodes.filter((s) => rosterCodeIds.has(s.id));
  const columnHeaders = Object.fromEntries(
    TOTAL_COLUMNS.map((col) => [col.key, headerText(col, getColumnCodes(col, rosterShiftCodes))])
  );

  const days = buildDays(year, month, period);
  const rowTotals = Object.fromEntries(
    employees.map((e) => [e.id, computeRowTotals(shifts[e.id] ?? {}, days, shiftByCode)])
  );
  const footerTotals = computeFooterTotals(employees, shifts, days, shiftByCode);
  const columnTotals = computeColumnTotals(employees, rowTotals);
  // Each code's times for this schedule's department and its sub-departments (the legends).
  const timesByCode = Object.fromEntries(shiftCodes.map((s) => [s.code, scheduleRanges(s, schedule.departmentId, departments, schedule.subDepartmentIds ?? [])]));

  return {
    department, year, month, period,
    daysInMonth: getDaysInMonth(year, month),
    monthLabel: `${MONTHS[month]} ${year}`,
    days, employees, shifts, shiftByCode, shiftCodesByEmployee, columnHeaders,
    rowTotals, footerTotals, columnTotals, timesByCode,
    employeeLines: schedule.employeeLines ?? [], // each row as kept on the schedule (rosterLineOf)
  };
}
