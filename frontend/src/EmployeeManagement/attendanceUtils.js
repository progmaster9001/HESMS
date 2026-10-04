import { toDateKey } from '../ScheduleTable/scheduleUtils';

/**
 * Turning one employee's fingerprint punches (GET /attendance) and their schedule into what the
 * Attendance tab charts: one row per day, how that day went, and totals.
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

/** Minutes after midnight of `dateKey` at which `punch` happened (more than 1440 the next day). */
const minutesFrom = (dateKey, punch) => dayDiff(dateKey, punch.date) * MINUTES_PER_DAY + toMinutes(punch.time);

/** Every date key of a month (`month` 0–11). */
export function monthDays(year, month) {
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => toDateKey(year, month, i + 1));
}

/**
 * One row per date in `dateKeys`:
 *   { date, day, code, status, start, end, in, out, lateMinutes, undertimeMinutes, workedMinutes, punches }
 * with `start`/`end`/`in`/`out` in minutes after that date's midnight (null when there's none).
 */
export function buildAttendanceDays({ dateKeys, employee, shiftMap, shiftCodes, punches, trackingSince, policy, now = new Date() }) {
  const codes = new Map(shiftCodes.map((c) => [c.code.toUpperCase(), c]));
  const byShiftDate = new Map();
  const unscheduledByDate = new Map();
  for (const punch of punches) {
    const [map, key] = punch.shiftDate ? [byShiftDate, punch.shiftDate] : [unscheduledByDate, punch.date];
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(punch);
  }
  const todayKey = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const nowMinutes = (date) => dayDiff(date, todayKey) * MINUTES_PER_DAY + now.getHours() * 60 + now.getMinutes();
  const outWindow = policy?.clockOutWindowMinutes ?? 60;

  return dateKeys.map((date) => {
    const code = shiftMap[date] ?? '';
    const shiftCode = codes.get(code.toUpperCase());
    const dayPunches = [...(byShiftDate.get(date) ?? []), ...(unscheduledByDate.get(date) ?? [])].sort(
      (a, b) => minutesFrom(date, a) - minutesFrom(date, b)
    );
    const row = { date, day: Number(date.slice(8)), code, status: 'none', start: null, end: null, in: null, out: null, lateMinutes: 0, undertimeMinutes: 0, workedMinutes: 0, punches: dayPunches };

    if (!shiftCode?.ranges?.length) {
      if (dayPunches.length) row.status = 'unscheduled';
      return row;
    }

    // Their time for the day: the one the punches matched, else the first of theirs.
    const scheduled = (byShiftDate.get(date) ?? []).filter((p) => p.shiftCode);
    const theirs = (employee?.shiftRanges ?? []).filter((r) => r.shiftCodeId === shiftCode.id).map((r) => r.rangeId);
    const range =
      (scheduled[0] && { start: scheduled[0].rangeStart, end: scheduled[0].rangeEnd }) ??
      shiftCode.ranges.find((r) => theirs.includes(r.id)) ??
      shiftCode.ranges[0];
    row.start = toMinutes(range.start);
    row.end = toMinutes(range.end);
    if (row.end <= row.start) row.end += MINUTES_PER_DAY;

    const firstIn = scheduled.find((p) => p.type === 'in');
    const lastOut = [...scheduled].reverse().find((p) => p.type === 'out');
    if (firstIn) {
      row.in = minutesFrom(date, firstIn);
      row.lateMinutes = firstIn.lateMinutes;
    }
    if (lastOut) {
      row.out = minutesFrom(date, lastOut);
      row.undertimeMinutes = lastOut.undertimeMinutes;
    }
    if (row.in !== null && row.out !== null) row.workedMinutes = Math.max(0, row.out - row.in);

    const current = nowMinutes(date);
    if (!trackingSince || date < trackingSince) row.status = 'untracked';
    else if (current < row.start && row.in === null) row.status = 'upcoming';
    else if (row.in === null && row.out === null) row.status = current > row.end + outWindow ? 'absent' : 'pending';
    else if (row.in === null || row.out === null) row.status = current > row.end + outWindow ? 'incomplete' : 'pending';
    else if (row.lateMinutes > 0) row.status = 'late';
    else if (row.undertimeMinutes > 0) row.status = 'undertime';
    else row.status = 'onTime';
    return row;
  });
}

/** Totals over day rows (see buildAttendanceDays). */
export function summarizeAttendance(days) {
  const counted = days.filter((d) => COUNTED.includes(d.status));
  const count = (status) => counted.filter((d) => d.status === status).length;
  const withIn = counted.filter((d) => d.in !== null);
  const present = counted.filter((d) => d.status !== 'absent');
  const arrivals = withIn.map((d) => d.in - d.start);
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
