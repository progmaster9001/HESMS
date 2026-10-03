import { buildDays, indexByCode, toDateKey } from '../ScheduleTable/scheduleUtils';

/** Shift-code groups that count as actually working (on duty) rather than off, on leave, etc. */
export const WORKING_GROUPS = ['present', 'onCall'];

/** This employee's raw { dateKey: code } map — `shifts` is the flat { employeeId: {...} } state. */
export const getEmployeeShiftMap = (shifts, employeeId) => shifts[employeeId] ?? {};

/** Today's half-month period ({ year, month, period }), using the same 1-15 / 16-end split the schedule uses. */
export function getCurrentPeriod(today = new Date()) {
  return { year: today.getFullYear(), month: today.getMonth(), period: today.getDate() <= 15 ? 1 : 2 };
}

/** Date keys for today's period. */
export function getCurrentPeriodDateKeys(today = new Date()) {
  const { year, month, period } = getCurrentPeriod(today);
  return buildDays(year, month, period).map((d) => d.key);
}

/** The last `days` date keys ending at `endDate` (inclusive) — for a rolling trailing window. */
export function buildTrailingDateKeys(days, endDate = new Date()) {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(endDate);
    d.setDate(d.getDate() - (days - 1 - i));
    return toDateKey(d.getFullYear(), d.getMonth(), d.getDate());
  });
}

/** Every date key from `startKey` to `endKey` (both 'YYYY-MM-DD', inclusive) — for a custom range. */
export function buildDateRangeKeys(startKey, endKey) {
  if (!startKey || !endKey) return [];
  const start = new Date(`${startKey}T00:00:00`);
  const end = new Date(`${endKey}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

  const keys = [];
  for (const d = start; d <= end; d.setDate(d.getDate() + 1)) {
    keys.push(toDateKey(d.getFullYear(), d.getMonth(), d.getDate()));
  }
  return keys;
}

/**
 * Summarizes an employee's assigned shifts across `dateKeys`:
 *  - `totalWorkingDays`: sum of each working shift's `value` (its workload weight) — the same
 *    way the schedule's own "Phy. Pres" / "Total Working Days" columns are computed, so a
 *    half-day counts as 0.5 and a 16-hour duty counts as 2, not just "1 shift".
 *  - `amCount` / `dayCount` / `pmCount` / `nightCount`: shifts tagged with that time of day (a code's
 *    `period`, set in the Shift Code Manager), regardless of which group they count toward.
 *  - `incentiveCount` / `unpaidCount`: days assigned a code in the 'incentive' / 'unpaid' group.
 *  - `holidayDutyCount`: days assigned a code flagged `isHoliday` that also counts as worked
 *    (its group is a working one) — a holiday taken off isn't "duty".
 *  - `assignedDays`: total days with any code assigned at all, used only to tell an empty
 *    window apart from one where every count above is legitimately zero.
 */
export function summarizeEmployeeWorkload({ employeeShiftMap, shiftCodes, dateKeys, workingGroups = WORKING_GROUPS }) {
  const shiftByCode = indexByCode(shiftCodes);
  let totalWorkingDays = 0;
  let amCount = 0;
  let dayCount = 0;
  let pmCount = 0;
  let nightCount = 0;
  let incentiveCount = 0;
  let unpaidCount = 0;
  let holidayDutyCount = 0;
  let assignedDays = 0;

  for (const key of dateKeys) {
    const code = employeeShiftMap[key];
    const shift = shiftByCode[code];
    if (!shift) continue;

    assignedDays += 1;
    const isWorking = workingGroups.includes(shift.group);
    if (isWorking) totalWorkingDays += shift.value ?? 0;
    if (shift.period === 'am') amCount += 1;
    else if (shift.period === 'day') dayCount += 1;
    else if (shift.period === 'pm') pmCount += 1;
    else if (shift.period === 'night') nightCount += 1;
    if (shift.group === 'incentive') incentiveCount += 1;
    if (shift.group === 'unpaid') unpaidCount += 1;
    if (shift.isHoliday && isWorking) holidayDutyCount += 1;
  }

  return { totalWorkingDays, amCount, dayCount, pmCount, nightCount, incentiveCount, unpaidCount, holidayDutyCount, assignedDays };
}

/**
 * Whether `totalWorkingDays` exceeds the configured max working days for one period — a flat
 * per-period cap (set from Employee Management > Configuration), not prorated to any other
 * window, so this only means something for "This period"; the trailing-30-day and custom-range
 * views don't evaluate it.
 */
export function evaluateOvertime({ totalWorkingDays, thresholdDaysPerPeriod }) {
  return { isOvertime: totalWorkingDays > thresholdDaysPerPeriod, thresholdDays: thresholdDaysPerPeriod };
}

/**
 * Every date (oldest first) this employee was assigned a shift code flagged `consumesLeaveCredit`
 * — the leave-credit form deducts one credit per entry here rather than storing consumption as
 * its own record, so it can never drift from whatever is actually on the schedule (removing the
 * shift refunds the credit automatically, since it just stops appearing in this list).
 */
export function getLeaveCreditConsumedDates(employeeShiftMap, shiftCodes) {
  const shiftByCode = indexByCode(shiftCodes);
  return Object.entries(employeeShiftMap)
    .filter(([, code]) => shiftByCode[code]?.consumesLeaveCredit)
    .map(([date, code]) => ({ date, code, name: shiftByCode[code].name }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Which of `employees` would have used more leave credits than they have, given `shifts`
 * ({ employeeId: { dateKey: code } }) — the same balance-minus-consumed arithmetic the employee
 * form shows as "remaining" (see getLeaveCreditConsumedDates), going negative. One entry per
 * offender: `{ employee, balance, used, over }`, where `over` is how many credits past their
 * balance they are.
 */
export function getLeaveCreditOverages(employees, shifts, shiftCodes) {
  return employees
    .map((employee) => {
      const used = getLeaveCreditConsumedDates(getEmployeeShiftMap(shifts, employee.id), shiftCodes).length;
      const balance = employee.leaveCredits ?? 0;
      return { employee, balance, used, over: used - balance };
    })
    .filter((entry) => entry.over > 0);
}
