import { DEFAULT_POLICY } from '../lib/domain.js';
import { createRng } from './simulationData.js';

/**
 * Biometric punches (fingerprint, face, card) for the simulated hospital (see simulate.js): a clock-in and a clock-out for
 * every worked shift up to `until`, the way the API would have stored them (AttendanceLog), so the
 * Attendance tab has something realistic to chart. simulate.js fills the whole schedule window (to the
 * end of this month, or further with --ahead), so every month can be looked at. Each employee gets a punctuality habit —
 * most are reliable, some often late — and the odd forgotten clock-out, early leave or no-show.
 *
 *   const punches = buildSimulatedAttendance(data, { seed: 1, until: new Date(2026, 11, 31, 23, 59) });
 *   // [{ employeeId: 'sim-emp-12', pin: '12', date, time, punchedAt, type, shiftCode, lateMinutes, … }]
 */
export function buildSimulatedAttendance(data, { seed = 1, until = new Date() } = {}) {
  const rng = createRng(seed * 7919 + 17);
  const between = (min, max) => min + rng() * (max - min);
  const chance = (p) => rng() < p;
  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeKey = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const atMinutes = (date, minutes) => {
    const d = new Date(`${date}T00:00:00`);
    d.setSeconds(Math.round(minutes * 60));
    return d;
  };
  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  const { lateGraceMinutes, undertimeGraceMinutes } = DEFAULT_POLICY;
  const codes = new Map(data.shiftCodes.map((c) => [c.code, c]));
  // Each employee's habit: [chance of being late, of leaving early].
  const habit = new Map(
    data.employees.map((e) => {
      const roll = rng();
      return [e.id, roll < 0.6 ? [0.03, 0.02] : roll < 0.88 ? [0.09, 0.05] : [0.24, 0.1]];
    })
  );
  const pinOf = new Map(data.employees.map((e) => [e.id, String(Number(e.idNo.replace(/\D/g, '')))]));

  const punches = [];
  for (const shift of data.shifts) {
    const code = codes.get(shift.code);
    if (!code?.ranges?.length) continue; // days off, leave, absences: nothing to punch
    const range = code.ranges[Math.floor(rng() * code.ranges.length)];
    const start = toMinutes(range.start);
    let end = toMinutes(range.end);
    if (end <= start) end += 24 * 60;
    if (atMinutes(shift.date, start) > until) continue; // past the end of what's simulated
    if (chance(0.015)) continue; // a no-show the schedule doesn't know about

    const [lateChance, earlyChance] = habit.get(shift.employeeId);
    const base = {
      employeeId: shift.employeeId,
      pin: pinOf.get(shift.employeeId),
      shiftDate: shift.date,
      shiftCode: code.code,
      rangeId: range.id,
      rangeStart: range.start,
      rangeEnd: range.end,
    };
    const punch = (minutes, type, extra) => {
      const at = atMinutes(shift.date, minutes);
      if (at > until) return;
      punches.push({ ...base, date: dateKey(at), time: timeKey(at), punchedAt: at, type, deviceStatus: type === 'in' ? 0 : 1, lateMinutes: 0, undertimeMinutes: 0, ...extra });
    };

    // Clock-in: usually a little early, sometimes past the grace period.
    const inAt = chance(lateChance) ? start + between(lateGraceMinutes + 1, 75) : start + between(-35, lateGraceMinutes - 3);
    const late = inAt - start > lateGraceMinutes ? Math.floor(inAt - start) : 0;
    punch(inAt, 'in', { lateMinutes: late });

    // Clock-out: usually on time or a bit after; sometimes early; now and then forgotten.
    if (chance(0.02)) continue;
    const outAt = chance(earlyChance) ? end - between(undertimeGraceMinutes + 1, 90) : end + between(-undertimeGraceMinutes + 3, 30);
    const under = end - outAt > undertimeGraceMinutes ? Math.ceil(end - outAt) : 0;
    punch(outAt, 'out', { undertimeMinutes: under });
  }
  return punches;
}
