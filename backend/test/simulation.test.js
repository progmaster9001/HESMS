import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { buildSimulatedAttendance } from '../src/seed/simulationAttendance.js';
import { buildSimulationData } from '../src/seed/simulationData.js';
import { simulationUri } from '../src/seed/simulationTarget.js';
import { simulateDatabase } from '../src/seed/simulate.js';
import { ShiftCode } from '../src/models/index.js';
import { startTestApp } from './helpers.js';

describe('simulation database target', () => {
  it('uses a separate database on the same server, keeping credentials and options', () => {
    assert.equal(simulationUri('mongodb://127.0.0.1:27017/hesms'), 'mongodb://127.0.0.1:27017/hesms_sim');
    assert.equal(
      simulationUri('mongodb+srv://u:p@cluster.example.net/hesms?retryWrites=true', 'demo_sim'),
      'mongodb+srv://u:p@cluster.example.net/demo_sim?retryWrites=true'
    );
  });

  it('refuses the real database and names without "sim"', () => {
    assert.throws(() => simulationUri('mongodb://127.0.0.1:27017/hesms_sim', 'HESMS_SIM'), /already uses/);
    assert.throws(() => simulationUri('mongodb://127.0.0.1:27017/hesms', 'hesms'), /must contain "sim"/);
    assert.throws(() => simulationUri('mongodb://127.0.0.1:27017/hesms', 'bad/sim'), /valid database name/);
  });
});

describe('simulated hospital', () => {
  const data = buildSimulationData({ employees: 120, months: 3, seed: 3, today: new Date(2026, 9, 4) });

  it('has the requested headcount and is repeatable', () => {
    assert.equal(data.employees.length, 120);
    const again = buildSimulationData({ employees: 120, months: 3, seed: 3, today: new Date(2026, 9, 4) });
    assert.deepEqual(again.employees, data.employees);
    assert.equal(again.shifts.length, data.shifts.length);
  });

  it('follows the API rules for schedules, shifts and leave credits', () => {
    const rostered = new Set();
    const names = new Set();
    for (const s of data.schedules) {
      assert.ok(s.signatoryIds.length <= 2, 'at most two signatories');
      const periodName = `${s.year}-${s.month}-${s.period}-${s.name.toLowerCase()}`;
      assert.ok(!names.has(periodName), 'schedule names are unique within a period');
      names.add(periodName);
      for (const id of s.employeeIds) {
        const key = `${s.year}-${s.month}-${s.period}-${id}`;
        assert.ok(!rostered.has(key), 'an employee is on one schedule per period');
        rostered.add(key);
      }
    }

    const days = new Set();
    for (const s of data.shifts) {
      assert.ok(!days.has(s.employeeId + s.date), 'one shift per employee per day');
      days.add(s.employeeId + s.date);
    }

    const codes = new Set(data.shiftCodes.map((c) => c.code));
    assert.ok(data.shifts.every((s) => codes.has(s.code)), 'every shift uses a known code');

    const consuming = new Set(data.shiftCodes.filter((c) => c.consumesLeaveCredit).map((c) => c.code));
    const used = {};
    data.shifts.forEach((s) => consuming.has(s.code) && (used[s.employeeId] = (used[s.employeeId] ?? 0) + 1));
    assert.ok(data.employees.every((e) => (used[e.id] ?? 0) <= e.leaveCredits), 'leave credits are never exceeded');
  });

  it('punches in and out for worked shifts up to now, as the API would read them', () => {
    const now = new Date(2026, 9, 4, 12, 0);
    const punches = buildSimulatedAttendance(data, { seed: 3, until: now });
    assert.ok(punches.length > 1000);
    assert.ok(punches.every((p) => p.punchedAt <= now), 'nothing from the future');
    const codes = new Map(data.shiftCodes.map((c) => [c.code, c]));
    assert.ok(punches.every((p) => codes.get(p.shiftCode)?.ranges.some((r) => r.id === p.rangeId)), 'one of the code\'s times');
    assert.ok(punches.every((p) => (p.type === 'in' ? p.undertimeMinutes === 0 : p.lateMinutes === 0)));
    const late = punches.filter((p) => p.lateMinutes > 0).length / punches.filter((p) => p.type === 'in').length;
    assert.ok(late > 0.02 && late < 0.2, `some late, most not (${late})`);
    assert.deepEqual(buildSimulatedAttendance(data, { seed: 3, until: now }).length, punches.length, 'repeatable');
    // Schedules (and so attendance) run to the end of this month by default, further with `ahead`.
    assert.equal(data.window.to, '2026-10-31');
    const longer = buildSimulationData({ employees: 60, months: 2, ahead: 2, seed: 3, today: new Date(2026, 9, 4) });
    assert.equal(longer.window.to, '2026-12-31');
    const all = buildSimulatedAttendance(longer, { seed: 3, until: new Date(2026, 11, 31, 23, 59) });
    assert.ok(all.some((p) => p.shiftDate.startsWith('2026-12')), 'December has punches when asked for');
  });
});

describe('simulated hospital, saved', () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.stop());

  it('stores each shift code with its Total column, so its shifts count (working, present…)', async () => {
    await simulateDatabase({ employees: 12, months: 1, seed: 2 });
    const byCode = Object.fromEntries((await ShiftCode.find({}).lean()).map((c) => [c.code, c.groups]));
    assert.deepEqual(byCode.D, ['present']);
    assert.deepEqual(byCode.RO, ['phyOff']);
    assert.deepEqual(byCode.OFF, []);
  });
});
