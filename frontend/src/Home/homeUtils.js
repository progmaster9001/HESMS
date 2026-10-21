import { inAnyGroup, rangesForDepartment } from '../ShiftCodeManager/shiftCodeUtils';
import {
  WORKING_GROUPS,
  getCurrentPeriod,
  getLeaveCreditConsumedDates,
  summarizeEmployeeWorkload,
} from '../EmployeeManagement/employeeScheduleUtils';
import { DEFAULT_LICENSE_EXPIRY_WARNING_DAYS } from '../constants/policy';
import { HOME_LIST_LIMIT } from './homeConfig';
import { calculateAge, employmentType, getLicenseStatus, tallyByStatus } from '../EmployeeManagement/employeeUtils';
import {
  buildDays,
  indexByCode,
  periodHasShifts,
  schedulesForPeriod,
  toDateKey,
} from '../ScheduleTable/scheduleUtils';

/**
 * Pure calculations behind the Home page's cards. Every function takes plain data — Home.jsx has
 * already narrowed `employees` / `schedules` to the departments the signed-in user may see, so
 * nothing here needs to know about privileges. "Working" (on duty) is the same notion the employee
 * form's Shift summary uses: a shift code in one of WORKING_GROUPS.
 */

/** 'YYYY-MM-DD' for a Date. */
export const dateKeyOf = (date) => toDateKey(date.getFullYear(), date.getMonth(), date.getDate());

/** Everyone who has a (known) shift code on `dateKey`, with that shift: `{ employee, code, shift, dateKey }[]`. */
export function getDayRows({ employees, shifts, shiftCodes, dateKey }) {
  const byCode = indexByCode(shiftCodes);
  return employees.flatMap((employee) => {
    const code = shifts[employee.id]?.[dateKey];
    const shift = code ? byCode[code] : undefined;
    return shift ? [{ employee, code, shift, dateKey }] : [];
  });
}

/**
 * Splits a day's rows into who's working, who's off/on leave, and how many of the working ones are
 * on each time of day (a code's `period`; anything without one — a 24-hour duty, say — is "other").
 */
export function splitDay(rows) {
  const working = rows.filter((row) => inAnyGroup(row.shift, WORKING_GROUPS));
  // Anything assigned that isn't working — a plain day off, leave, an incentive/holiday off, unpaid
  // leave — counts as off (a code like OFF has no group of its own, so this can't go by group).
  const off = rows.filter((row) => !inAnyGroup(row.shift, WORKING_GROUPS));
  const byPeriod = { am: 0, day: 0, pm: 0, night: 0, other: 0 };
  for (const row of working) {
    const key = ['am', 'day', 'pm', 'night'].includes(row.shift.period) ? row.shift.period : 'other';
    byPeriod[key] += 1;
  }
  return { working, off, byPeriod };
}

/**
 * Employees on a schedule that covers `today`'s period who still have no shift for today — they're
 * rostered, just not assigned yet. `schedules` is an array of schedule records.
 */
export function unassignedToday({ schedules, employees, shifts, today }) {
  const { year, month, period } = getCurrentPeriod(today);
  const dateKey = dateKeyOf(today);
  const rostered = new Set();
  schedulesForPeriod(schedules, year, month, period).forEach((s) => s.employeeIds.forEach((id) => rostered.add(id)));
  return employees.filter((e) => rostered.has(e.id) && !shifts[e.id]?.[dateKey]);
}

const minutesOf = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * A working row's time ranges: the employee's own for that shift code (picked on their form), or
 * when they have none picked, the code's times for their department (all of them when none are);
 * [] for a code without times. `departments` says which main department theirs is under.
 */
export function rangesOf({ employee, shift }, departments = []) {
  const all = shift.ranges ?? [];
  const theirs = (employee.shiftRanges ?? []).filter((r) => r.shiftCodeId === shift.id).map((r) => r.rangeId);
  const picked = all.filter((r) => theirs.includes(r.id));
  return picked.length ? picked : rangesForDepartment(shift, employee.departmentId, departments);
}

/**
 * Who is on duty right now: today's working rows whose time range covers `now`, and yesterday's
 * whose shift runs past midnight into it (a night shift). Each comes back with the `range` that
 * covers now. A shift code without times can't say when it's on, so it isn't counted here.
 */
export function onDutyNow({ todayRows, yesterdayRows, now, departments = [] }) {
  const current = now.getHours() * 60 + now.getMinutes();
  const covering = (row, dayOffset) =>
    rangesOf(row, departments).find((range) => {
      const start = dayOffset + minutesOf(range.start);
      let end = dayOffset + minutesOf(range.end);
      if (end <= start) end += 24 * 60;
      return current >= start && current < end;
    });
  const result = [];
  const seen = new Set();
  for (const [rows, offset] of [
    [todayRows, 0],
    [yesterdayRows, -24 * 60],
  ]) {
    for (const row of rows) {
      const range = covering(row, offset);
      if (range && !seen.has(row.employee.id)) {
        seen.add(row.employee.id);
        result.push({ ...row, range });
      }
    }
  }
  return result;
}

/** PRC licenses that have expired or expire within `warningDays` (Configuration) — expired first. */
export function licenseAlerts(employees, warningDays) {
  return employees
    .map((employee) => ({ employee, status: getLicenseStatus(employee.licenseValidUntil, warningDays) }))
    .filter(({ status }) => status && status.key !== 'valid')
    .sort((a, b) => Number(b.status.key === 'expired') - Number(a.status.key === 'expired'));
}

/**
 * Employees whose working days this period already exceed the configured per-period threshold
 * (Employee Management > Configuration) — most over first. Nothing is flagged when no threshold is set.
 */
export function overtimeAlerts({ employees, shifts, shiftCodes, threshold, today }) {
  if (!threshold || threshold <= 0) return [];
  const { year, month, period } = getCurrentPeriod(today);
  const dateKeys = buildDays(year, month, period).map((d) => d.key);
  return employees
    .map((employee) => ({
      employee,
      days: summarizeEmployeeWorkload({ employeeShiftMap: shifts[employee.id] ?? {}, shiftCodes, dateKeys }).totalWorkingDays,
    }))
    .filter(({ days }) => days > threshold)
    .sort((a, b) => b.days - a.days);
}

/** This period's schedules that don't have a single saved shift yet. */
export function emptySchedules({ schedules, shifts, today }) {
  const { year, month, period } = getCurrentPeriod(today);
  return schedulesForPeriod(schedules, year, month, period).filter(
    (s) => !periodHasShifts(s.employeeIds, shifts, year, month, period)
  );
}

/**
 * Splits cards into two columns of about equal height. With only a handful of cards it's cheap to
 * try every possible split and keep the most even one — a greedy "tallest first" fit can leave one
 * column well short. `items` are `{ key, order, height }` where `height` is an estimate in px (good
 * enough to avoid a big hole under one column, not pixel-exact); each column comes back in the
 * cards' natural `order`, with the first card always in the left column. A card with `column`
 * (0 left, 1 right) always goes in that column.
 */
export function balanceColumns(items) {
  const GAP = 16;
  const columnHeight = (list) => list.reduce((sum, item) => sum + item.height, 0) + Math.max(0, list.length - 1) * GAP;

  let best = null;
  for (let mask = 0; mask < 1 << items.length; mask += 1) {
    const left = [];
    const right = [];
    items.forEach((item, index) => ((mask >> index) & 1 ? right : left).push(item));
    if (items.some((item, index) => item.column !== undefined && item.column !== ((mask >> index) & 1))) continue;
    const difference = Math.abs(columnHeight(left) - columnHeight(right));
    if (!best || difference < best.difference) best = { difference, columns: [left, right] };
  }

  const first = [...items].sort((x, y) => x.order - y.order)[0];
  const columns = best.columns[0].includes(first) ? best.columns : [best.columns[1], best.columns[0]];
  return columns.map((column) => [...column].sort((x, y) => x.order - y.order));
}

/** Employees with a birthday in `today`'s month, soonest day first: `{ employee, day }[]`. */
export function birthdaysThisMonth(employees, today) {
  const month = today.getMonth() + 1;
  return employees
    .map((employee) => {
      const [, m, d] = (employee.dateOfBirth ?? '').split('-').map(Number);
      return { employee, month: m, day: d };
    })
    .filter((entry) => entry.month === month && entry.day)
    .sort((a, b) => a.day - b.day)
    .map(({ employee, day }) => ({ employee, day }));
}

/* ---------- chart data ---------- */

/**
 * For each date key: how many of `employees` are on duty, split by time of day (a shift code's
 * `period`; no period = "other"), and how many have any shift at all. Feeds the trend, shift-mix
 * and next-7-days charts.
 */
export function dayCounts({ employees, shifts, shiftCodes, dateKeys }) {
  const byCode = indexByCode(shiftCodes);
  return dateKeys.map((key) => {
    const counts = { key, onDuty: 0, am: 0, day: 0, pm: 0, night: 0, other: 0, assigned: 0 };
    for (const employee of employees) {
      const shift = byCode[shifts[employee.id]?.[key]];
      if (!shift) continue;
      counts.assigned += 1;
      if (!inAnyGroup(shift, WORKING_GROUPS)) continue;
      counts.onDuty += 1;
      counts[['am', 'day', 'pm', 'night'].includes(shift.period) ? shift.period : 'other'] += 1;
    }
    return counts;
  });
}

/** The days of today's schedule period (1–15 or 16–end): `{ day, key, ... }[]` from buildDays. */
export function currentPeriodDays(today) {
  const { year, month, period } = getCurrentPeriod(today);
  return buildDays(year, month, period);
}

/** Employees per status, in the Status tab's order, with each status's own color: `{ name, count, color }[]`. */
export const statusBreakdown = (employees, statuses) => tallyByStatus(employees, statuses);

const bandOf = (value, bands) => bands.find(([, min, max]) => value >= min && value < max)?.[0];
const countBands = (values, bands) => {
  const counts = new Map(bands.map(([label]) => [label, 0]));
  values.forEach((value) => {
    const label = value === null ? undefined : bandOf(value, bands);
    if (label) counts.set(label, counts.get(label) + 1);
  });
  return bands.map(([label]) => ({ label, count: counts.get(label) }));
};

// Short labels — the chart's axis title says "Years of service", and they all have to fit on a phone.
const TENURE_BANDS = [['Under 1', 0, 1], ['1–3', 1, 3], ['3–5', 3, 5], ['5–10', 5, 10], ['10+', 10, Infinity]];
const AGE_BANDS = [['Under 25', 0, 25], ['25–34', 25, 35], ['35–44', 35, 45], ['45–54', 45, 55], ['55+', 55, Infinity]];

/** Years of service per employee (from `dateHired`), bucketed. */
export function tenureBands(employees, today) {
  const years = employees.map((e) => {
    const hired = new Date(`${e.dateHired}T00:00:00`);
    return Number.isNaN(hired.getTime()) ? null : (today - hired) / (365.25 * 24 * 60 * 60 * 1000);
  });
  return countBands(years, TENURE_BANDS);
}

/** Age per employee (from `dateOfBirth`), bucketed. */
export const ageBands = (employees) => countBands(employees.map((e) => calculateAge(e.dateOfBirth)), AGE_BANDS);

/** Counts of an arbitrary label per employee, in first-seen order: `{ label, count }[]`. */
function countBy(employees, labelOf) {
  const counts = new Map();
  employees.forEach((employee) => {
    const label = labelOf(employee);
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  });
  return [...counts.entries()].map(([label, count]) => ({ label, count }));
}

export const sexSplit = (employees) => countBy(employees, (e) => e.sex);
export const employmentSplit = (employees) => countBy(employees, (e) => employmentType(e.dateHired));

/** The `limit` most common positions, biggest first. */
export function topPositions(employees, limit = 8) {
  return countBy(employees, (e) => e.position)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

/**
 * Licensed employees' PRC license standing: counts of valid / expiring soon / expired, plus the
 * `warningDays` "soon" means (null when nobody is licensed).
 */
export function licenseBreakdown(employees, warningDays) {
  const counts = { valid: 0, expiring: 0, expired: 0 };
  let licensed = 0;
  employees.forEach((employee) => {
    const status = getLicenseStatus(employee.licenseValidUntil, warningDays);
    if (!status) return;
    licensed += 1;
    counts[status.key] += 1;
  });
  return licensed === 0 ? null : { ...counts, warningDays: warningDays ?? DEFAULT_LICENSE_EXPIRY_WARNING_DAYS };
}

/**
 * Leave credits: how many employees have 0 / 1 / 2 / 3+ whole credits left (their balance minus the
 * credits their saved shifts already use), and how many leave days are taken this period.
 */
export function leaveBreakdown({ employees, shifts, shiftCodes, today }) {
  const periodKeys = new Set(currentPeriodDays(today).map((d) => d.key));
  const bins = [{ label: '0', count: 0 }, { label: '1', count: 0 }, { label: '2', count: 0 }, { label: '3+', count: 0 }];
  let takenThisPeriod = 0;
  employees.forEach((employee) => {
    const consumed = getLeaveCreditConsumedDates(shifts[employee.id] ?? {}, shiftCodes);
    takenThisPeriod += consumed.filter(({ date }) => periodKeys.has(date)).length;
    const left = Math.max(0, Math.floor((employee.leaveCredits ?? 0) - consumed.length));
    bins[Math.min(left, 3)].count += 1;
  });
  return { bins, takenThisPeriod };
}

/** Whether a Home list has more than its card shows (so it needs a View all button — CappedList.jsx). */
export const hasMore = (items, limit = HOME_LIST_LIMIT) => items.length > limit;
