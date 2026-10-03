import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildSimulationData } from '../src/seed/simulationData.js';
import { simulationUri } from '../src/seed/simulationTarget.js';

describe('simulation database target', () => {
  it('uses a separate database on the same server, keeping credentials and options', () => {
    assert.equal(simulationUri('mongodb://127.0.0.1:27017/hhesms'), 'mongodb://127.0.0.1:27017/hhesms_sim');
    assert.equal(
      simulationUri('mongodb+srv://u:p@cluster.example.net/hhesms?retryWrites=true', 'demo_sim'),
      'mongodb+srv://u:p@cluster.example.net/demo_sim?retryWrites=true'
    );
  });

  it('refuses the real database and names without "sim"', () => {
    assert.throws(() => simulationUri('mongodb://127.0.0.1:27017/hhesms_sim', 'HHESMS_SIM'), /already uses/);
    assert.throws(() => simulationUri('mongodb://127.0.0.1:27017/hhesms', 'hhesms'), /must contain "sim"/);
    assert.throws(() => simulationUri('mongodb://127.0.0.1:27017/hhesms', 'bad/sim'), /valid database name/);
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
});
