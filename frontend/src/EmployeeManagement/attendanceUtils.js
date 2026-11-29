import { rangesForDepartment } from '../ShiftCodeManager/shiftCodeUtils';
import { toDateKey } from '../ScheduleTable/scheduleUtils';

/**
 * Turning one employee's biometric punches (GET /attendance) and their schedule into what the
 * Attendance tab charts: one row per day, how that day went, and totals.
 *
 * Each day is worked out here, from the punches' times against the schedule as it is NOW and the
 * Configuration rules — not from how each punch was read when it arrived. So punches that came in
 * late (Download data after the app or the device was disconnected) or a schedule changed after
 * the fact still count for the shift they belong to.
 *
 * A punch recorded by hand for a shift (`override`: { shiftDate, type, reason, byName } — a missing
 * clock-in or clock-out, fixed on this tab) is that shift's clock-in / clock-out, whatever its time.
 *
 * A day's status:
 *   onTime / late / undertime  worked, clocked in and out (late wins when both)
 *   incomplete                 a clock-in without a clock-out, or the other way round, once the shift is over
 *   absent                     a working shift with no punches at all, once it's over
 *   pending                    today's shift, not over yet
 *   upcoming                   a working shift that hasn't started
 *   untracked                  before the first punch was ever recorded — no device yet, so no verdict
 *   unscheduled                punched on a day without a working shift
 *   none                       a day off, leave, or nothing scheduled
 */

export const DAY_STATUSES = {
  onTime: { label: 'On time', color: 'var(--viz-good)' },
  late: { label: 'Late', color: 'var(--viz-orange)' },
  undertime: { label: 'Undertime', color: 'var(--viz-violet)' },
  incomplete: { label: 'Missing punch', color: 'var(--viz-warning)' },
  absent: { label: 'Absent', color: 'var(--viz-critical)' },
};
/** The statuses that count toward a verdict, in chart order. */
export const COUNTED = ['onTime', 'late', 'undertime', 'incomplete', 'absent'];

const MINUTES_PER_DAY = 24 * 60;
const toMinutes = (hhmm = '') => {
  const [h = 0, m = 0, s = 0] = hhmm.split(':').map(Number);
  return h * 60 + m + s / 60;
};
const dayDiff = (fromKey, toKey) => Math.round((new Date(`${toKey}T00:00:00`) - new Date(`${fromKey}T00:00:00`)) / 86_400_000);
const dayBefore = (key) => {
  const d = new Date(`${key}T00:00:00`);
  d.setDate(d.getDate() - 1);
  return toDateKey(d.getFullYear(), d.getMonth(), d.getDate());
};

/** Minutes after midnight of `dateKey` at which `punch` happened (more than 1440 the next day). */
const minutesFrom = (dateKey, punch) => dayDiff(dateKey, punch.date) * MINUTES_PER_DAY + toMinutes(punch.time);
/** A punch's identity, to match it between the punch list and the day rows. */
export const punchKey = (p) => p.id ?? `${p.date} ${p.time}`;

/** How the device identified them (its verify mode, ZKTeco's numbering), or '' when it didn't say. */
const VERIFY_METHODS = { 0: 'Password', 1: 'Fingerprint', 2: 'Card', 3: 'Password', 4: 'Card', 15: 'Face', 25: 'Palm' };
export const verifyMethod = (punch) => VERIFY_METHODS[punch?.verifyMode] ?? '';

/** Every date key of a month (`month` 0–11). */
export function monthDays(year, month) {
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => toDateKey(year, month, i + 1));
}

/**
 * One row per date in `dateKeys`:
 *   { date, day, code, status, start, end, in, out, lateMinutes, undertimeMinutes, workedMinutes, punches,
 *     inKey, outKey, claimed }
 * with `start`/`end`/`in`/`out` in minutes after that date's midnight (null when there's none),
 * `inKey`/`outKey` the punchKey of the clock-in/out punch, and `claimed` every punch the shift took.
 *
 * A working day's punches are the ones inside its window — from `clockInWindowMinutes` before the
 * start to `clockOutWindowMinutes` after the end — not already taken by the day before (a night
 * shift's clock-out the next morning). The first one up to the shift's midpoint is the clock-in, the
 * last one after it the clock-out. With several time ranges for the code (theirs, or all of them),
 * the one the punches fit best counts. Late = clocked in more than `lateGraceMinutes` after the
 * start (counted from the start); undertime = out more than `undertimeGraceMinutes` before the end.
 */
export function buildAttendanceDays({ dateKeys, employee, shiftMap, shiftCodes, punches, trackingSince, policy, departments = [], now = new Date() }) {
  const codes = new Map(shiftCodes.map((c) => [c.code.toUpperCase(), c]));
  const inWindow = policy?.clockInWindowMinutes ?? 60;
  const outWindow = policy?.clockOutWindowMinutes ?? 60;
  const lateGrace = policy?.lateGraceMinutes ?? 15;
  const underGrace = policy?.undertimeGraceMinutes ?? 15;
  const sorted = [...punches].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  // Punches recorded by hand belong to their shift only (never read into another's window).
  const taken = new Set(sorted.filter((p) => p.override?.shiftDate).map(punchKey)); // punches a shift has claimed
  const fixedFor = (date, type) => sorted.find((p) => p.override?.shiftDate === date && p.override.type === type) ?? null;

  const todayKey = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const nowMinutes = (date) => dayDiff(date, todayKey) * MINUTES_PER_DAY + now.getHours() * 60 + now.getMinutes();

  /** A working day's shift: its time range for the day and the punches inside its window. */
  const readShift = (date, shiftCode) => {
    const theirs = (employee?.shiftRanges ?? []).filter((r) => r.shiftCodeId === shiftCode.id).map((r) => r.rangeId);
    const ranges = shiftCode.ranges.filter((r) => theirs.includes(r.id));
    const candidates = (ranges.length ? ranges : rangesForDepartment(shiftCode, employee?.departmentId, departments)).map((range) => {
      const start = toMinutes(range.start);
      let end = toMinutes(range.end);
      if (end <= start) end += MINUTES_PER_DAY;
      const inside = sorted.filter((p) => {
        if (taken.has(punchKey(p))) return false;
        const m = minutesFrom(date, p);
        return m >= start - inWindow && m <= end + outWindow;
      });
      // How far the first punch is from the start, plus (with more than one) the last from the end.
      const fit = inside.length
        ? Math.abs(minutesFrom(date, inside[0]) - start) + (inside.length > 1 ? Math.abs(minutesFrom(date, inside[inside.length - 1]) - end) : 0)
        : Infinity;
      return { start, end, inside, fit };
    });
    // The range the punches fit best (start and end nearest the first and last punch); with none, the first.
    return candidates.reduce((best, c) => (c.inside.length > best.inside.length || (c.inside.length === best.inside.length && c.fit < best.fit) ? c : best));
  };

  // Working days first, from the day before the first (its night shift can end in this range), so
  // each claims its punches in order; then the rest.
  const rows = [dayBefore(dateKeys[0]), ...dateKeys].map((date) => {
    const code = shiftMap[date] ?? '';
    const shiftCode = codes.get(code.toUpperCase());
    const dayPunches = sorted.filter((p) => p.date === date);
    const row = { date, day: Number(date.slice(8)), code, status: 'none', start: null, end: null, in: null, out: null, lateMinutes: 0, undertimeMinutes: 0, workedMinutes: 0, punches: dayPunches, inKey: null, outKey: null, claimed: [], fixedIn: null, fixedOut: null };
    if (!shiftCode?.ranges?.length) return row;

    const { start, end, inside } = readShift(date, shiftCode);
    inside.forEach((p) => taken.add(punchKey(p)));
    row.claimed = inside.map(punchKey);
    row.start = start;
    row.end = end;
    const middle = (start + end) / 2;
    const ins = inside.filter((p) => minutesFrom(date, p) <= middle);
    const outs = inside.filter((p) => minutesFrom(date, p) > middle);
    if (ins.length) {
      row.in = minutesFrom(date, ins[0]);
      row.inKey = punchKey(ins[0]);
    }
    if (outs.length) {
      row.out = minutesFrom(date, outs[outs.length - 1]);
      row.outKey = punchKey(outs[outs.length - 1]);
    }
    // Recorded by hand: these are the clock-in / clock-out, whatever else was punched.
    row.fixedIn = fixedFor(date, 'in');
    row.fixedOut = fixedFor(date, 'out');
    if (row.fixedIn) {
      row.in = minutesFrom(date, row.fixedIn);
      row.inKey = punchKey(row.fixedIn);
      row.claimed.push(row.inKey);
    }
    if (row.fixedOut) {
      row.out = minutesFrom(date, row.fixedOut);
      row.outKey = punchKey(row.fixedOut);
      row.claimed.push(row.outKey);
    }
    // counted from the end of the grace period 
    if (row.in !== null && row.in - start > lateGrace) row.lateMinutes = Math.floor(row.in - start - lateGrace);
    if (row.out !== null && end - row.out > underGrace) row.undertimeMinutes = Math.ceil(end - row.out);
    if (row.in !== null && row.out !== null) row.workedMinutes = Math.max(0, row.out - row.in);

    const current = nowMinutes(date);
    if (!trackingSince || date < trackingSince) row.status = 'untracked';
    else if (current < start && row.in === null) row.status = 'upcoming';
    else if (row.in === null && row.out === null) row.status = current > end + outWindow ? 'absent' : 'pending';
    else if (row.in === null || row.out === null) row.status = current > end + outWindow ? 'incomplete' : 'pending';
    else if (row.lateMinutes > 0) row.status = 'late';
    else if (row.undertimeMinutes > 0) row.status = 'undertime';
    else row.status = 'onTime';
    return row;
  });

  // A day without a working shift that still has punches no shift claimed: unscheduled.
  for (const row of rows) {
    if (row.start === null && row.punches.some((p) => !taken.has(punchKey(p)))) row.status = 'unscheduled';
  }
  return rows.slice(1);
}

/** Totals over day rows (see buildAttendanceDays). */
export function summarizeAttendance(days) {
  const counted = days.filter((d) => COUNTED.includes(d.status));
  const count = (status) => counted.filter((d) => d.status === status).length;
  const withIn = counted.filter((d) => d.in !== null);
  const present = counted.filter((d) => d.status !== 'absent');
  const arrivals = withIn.map((d) => (d.lateMinutes > 0 ? d.lateMinutes : Math.min(d.in - d.start, 0)));
  return {
    scheduled: counted.length,
    present: present.length,
    attendanceRate: counted.length ? present.length / counted.length : null,
    onTimeRate: withIn.length ? withIn.filter((d) => d.lateMinutes === 0).length / withIn.length : null,
    lateDays: counted.filter((d) => d.lateMinutes > 0).length,
    lateMinutes: counted.reduce((sum, d) => sum + d.lateMinutes, 0),
    undertimeDays: counted.filter((d) => d.undertimeMinutes > 0).length,
    undertimeMinutes: counted.reduce((sum, d) => sum + d.undertimeMinutes, 0),
    absent: count('absent'),
    incomplete: count('incomplete'),
    byStatus: Object.fromEntries(COUNTED.map((status) => [status, count(status)])),
    averageArrival: arrivals.length ? arrivals.reduce((a, b) => a + b, 0) / arrivals.length : null,
    workedHours: counted.reduce((sum, d) => sum + d.workedMinutes, 0) / 60,
    unscheduled: days.filter((d) => d.status === 'unscheduled').length,
  };
}

/** How clock-ins compare with the shift's start, in buckets (minutes; negative = early). */
export const ARRIVAL_BUCKETS = [
  { label: '30+ early', test: (m) => m <= -30 },
  { label: '15–30 early', test: (m) => m > -30 && m <= -15 },
  { label: '0–15 early', test: (m) => m > -15 && m <= 0 },
  { label: 'Grace', test: (m, grace) => m > 0 && m <= grace },
  { label: 'Late', test: (m, grace) => m > grace },
];

export function arrivalHistogram(days, graceMinutes) {
  const arrivals = days.filter((d) => COUNTED.includes(d.status) && d.in !== null).map((d) => d.in - d.start);
  return ARRIVAL_BUCKETS.map((b) => ({ bucket: b.label, Days: arrivals.filter((m) => b.test(m, graceMinutes)).length }));
}

/** "6AM", "6:30PM" for minutes after midnight (wrapping past midnight). */
export function clockLabel(minutes) {
  const m = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(m / 60);
  const min = m % 60;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${min ? `:${String(min).padStart(2, '0')}` : ''}${h < 12 ? 'AM' : 'PM'}`;
}

/** "1h 25m", "45m". */
export function durationLabel(minutes) {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}
