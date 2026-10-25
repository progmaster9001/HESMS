import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';
import { Schedule, Shift } from '../src/models/index.js';

let ctx;
let admin;
let accounting;
let members;

const schedule = (overrides = {}) => ({
  departmentId: accounting.id,
  year: 2026,
  month: 0,
  period: 1,
  name: 'Day Crew',
  employeeIds: members.slice(0, 2).map((e) => e.id),
  signatoryIds: [],
  ...overrides,
});

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn();
  accounting = (await admin.get('/api/departments')).body.data.find((d) => d.name === 'Accounting');
  members = (await admin.get(`/api/employees?department=${accounting.id}`)).body.data;
});

describe('schedules', () => {
  it('creates, lists with filters, reads and deletes', async () => {
    const created = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    assert.equal(created.period, 1);
    assert.equal((await admin.get('/api/schedules?year=2026&month=0&period=1')).body.data.length, 1);
    assert.equal((await admin.get('/api/schedules?period=2')).body.data.length, 0);
    await admin.get(`/api/schedules/${created.id}`).expect(200);
    await admin.delete(`/api/schedules/${created.id}`).expect(204);
    await admin.get(`/api/schedules/${created.id}`).expect(404);
  });

  it('keeps who created it, and fills it in for older ones from their history', async () => {
    const created = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    const listed = () => admin.get('/api/schedules').then((res) => res.body.data.find((s) => s.id === created.id));
    const name = (await listed()).createdBy.name;
    assert.ok(name);
    // Made before the creator was kept: its "created" version still names them.
    await Schedule.updateOne({ _id: created.id }, { $unset: { createdBy: 1 } });
    assert.equal((await listed()).createdBy.name, name);
  });

  it('keeps names unique within a period, reusable in other periods', async () => {
    await admin.post('/api/schedules').send(schedule()).expect(201);
    const dup = await admin.post('/api/schedules').send(schedule({ name: ' day crew ', employeeIds: [members[2].id] })).expect(422);
    assert.match(dup.body.error.fields.name, /already exists in this half/);
    await admin.post('/api/schedules').send(schedule({ period: 2 })).expect(201);
    await admin.post('/api/schedules').send(schedule({ month: 1 })).expect(201);
  });

  it('never puts an employee on two schedules in the same period', async () => {
    await admin.post('/api/schedules').send(schedule()).expect(201);
    const res = await admin.post('/api/schedules').send(schedule({ name: 'Night Crew', employeeIds: [members[0].id] })).expect(422);
    assert.ok(res.body.error.fields.employeeIds);
  });

  it('only accepts the department’s schedulable employees and valid period data', async () => {
    const nurse = (await admin.get('/api/employees?search=Staff Nurse&limit=1')).body.data[0];
    assert.ok((await admin.post('/api/schedules').send(schedule({ employeeIds: [nurse.id] })).expect(422)).body.error.fields.employeeIds);
    const bad = await admin.post('/api/schedules').send(schedule({ month: 12, period: 3, year: 'x', employeeIds: [] })).expect(422);
    for (const field of ['month', 'period', 'year']) assert.ok(bad.body.error.fields[field], field);
    assert.ok((await admin.post('/api/schedules').send(schedule({ signatoryIds: [members[0].id] })).expect(422)).body.error.fields.signatoryIds);
  });

  it('rejects invalid filter values', async () => {
    await admin.get('/api/schedules?month=13').expect(400);
    await admin.get('/api/shifts?from=yesterday').expect(400);
  });
});

describe('shifts', () => {
  it('saves, replaces and clears a period’s shifts, and lists them by range', async () => {
    const { id } = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    const [a, b] = members;
    await admin
      .put(`/api/schedules/${id}/shifts`)
      .send({ shifts: [{ employeeId: a.id, date: '2026-01-01', code: 'AM' }, { employeeId: b.id, date: '2026-01-02', code: 'PM' }] })
      .expect(200);
    assert.equal((await admin.get('/api/shifts?from=2026-01-01&to=2026-01-15')).body.data.length, 2);

    // A save replaces the whole period for the roster.
    await admin.put(`/api/schedules/${id}/shifts`).send({ shifts: [{ employeeId: a.id, date: '2026-01-03', code: 'N' }] }).expect(200);
    assert.deepEqual((await admin.get('/api/shifts')).body.data, [{ employeeId: a.id, date: '2026-01-03', code: 'N' }]);

    await admin.delete(`/api/schedules/${id}`).expect(204);
    assert.equal((await admin.get('/api/shifts')).body.data.length, 0);
  });

  it('rejects shifts outside the period or roster, unknown codes and duplicates', async () => {
    const { id } = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    const save = (shifts) => admin.put(`/api/schedules/${id}/shifts`).send({ shifts }).expect(422);
    await save([{ employeeId: members[0].id, date: '2026-01-20', code: 'AM' }]);
    await save([{ employeeId: members[4].id, date: '2026-01-02', code: 'AM' }]);
    await save([{ employeeId: members[0].id, date: '2026-01-02', code: 'NOPE' }]);
    await save([{ employeeId: members[0].id, date: '2026-01-02', code: 'AM' }, { employeeId: members[0].id, date: '2026-01-02', code: 'PM' }]);
    await admin.put(`/api/schedules/${id}/shifts`).send({ shifts: 'everything' }).expect(422);
  });

  it('saves leave-consuming shifts past an employee’s leave credits (the balance just goes negative)', async () => {
    const { id } = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    const employee = members[0];
    const sickDays = Array.from({ length: employee.leaveCredits + 1 }, (_, i) => ({ employeeId: employee.id, date: `2026-01-0${i + 1}`, code: 'SL' }));
    await admin.put(`/api/schedules/${id}/shifts`).send({ shifts: sickDays }).expect(200);
    const saved = (await admin.get('/api/shifts')).body.data.filter((s) => s.employeeId === employee.id && s.code === 'SL');
    assert.equal(saved.length, employee.leaveCredits + 1);
  });

  it('clears leftover period shifts for the dialog’s candidates — never another schedule’s roster', async () => {
    // Someone already rostered (and with a shift) on another schedule this period…
    const other = (await admin.post('/api/schedules').send(schedule({ name: 'Other', employeeIds: [members[4].id] })).expect(201)).body.data;
    await admin.put(`/api/schedules/${other.id}/shifts`).send({ shifts: [{ employeeId: members[4].id, date: '2026-01-05', code: 'AM' }] }).expect(200);
    // …and a leftover shift for someone on no schedule (e.g. data from before a schedule was rebuilt).
    await Shift.create({ employeeId: members[0].id, date: '2026-01-05', code: 'PM' });

    await admin
      .post('/api/schedules')
      .send(schedule({ name: 'Fresh', employeeIds: [members[0].id], resetShiftsFor: [members[0].id, members[4].id] }))
      .expect(201);
    assert.deepEqual((await admin.get('/api/shifts')).body.data, [{ employeeId: members[4].id, date: '2026-01-05', code: 'AM' }]);
  });
});

describe('presets', () => {
  it('creates, updates and deletes with validation', async () => {
    const created = (await admin.post('/api/presets').send({ name: 'Crew A', departmentId: accounting.id, employeeIds: [members[0].id] }).expect(201)).body.data;
    await admin.put(`/api/presets/${created.id}`).send({ ...created, name: 'Crew B' }).expect(200);
    assert.equal((await admin.get('/api/presets')).body.data[0].name, 'Crew B');
    assert.ok((await admin.post('/api/presets').send({ name: '', departmentId: accounting.id, employeeIds: [] }).expect(422)).body.error.fields.name);
    await admin.delete(`/api/presets/${created.id}`).expect(204);
  });
});

describe('several sub-departments', () => {
  it('a schedule or preset for some sub-departments takes only their staff; one or all of them is tidied', async () => {
    const { Employee } = await import('../src/models/index.js');
    const departments = (await admin.get('/api/departments')).body.data;
    const nursing = departments.find((d) => d.name === 'Nursing');
    const [icu, er, ward] = ['ICU', 'ER', 'Ward'].map((name) => departments.find((d) => d.name === name && d.parentId === nursing.id));
    const nurses = (await admin.get(`/api/employees?department=${nursing.id}&limit=50`)).body.data.filter((e) => e.status === 'Active');
    const [a, b, c, d] = nurses; // d stays in Nursing itself
    await Employee.updateOne({ _id: a.id }, { $set: { departmentId: icu.id } });
    await Employee.updateOne({ _id: b.id }, { $set: { departmentId: er.id } });
    await Employee.updateOne({ _id: c.id }, { $set: { departmentId: ward.id } });
    const base = { departmentId: nursing.id, year: 2026, month: 0, period: 1, signatoryIds: [] };

    const two = (await admin.post('/api/schedules').send({ ...base, name: 'ICU and ER', subDepartmentIds: [er.id, icu.id], employeeIds: [a.id, b.id] }).expect(201)).body.data;
    assert.equal(two.departmentId, nursing.id);
    assert.deepEqual([...two.subDepartmentIds].sort(), [icu.id, er.id].sort());
    // Ward's staff and Nursing's own aren't theirs.
    for (const other of [c, d]) {
      const refused = await admin.post('/api/schedules').send({ ...base, period: 2, name: 'Other', subDepartmentIds: [icu.id, er.id], employeeIds: [other.id] }).expect(422);
      assert.ok(refused.body.error.fields.employeeIds);
    }
    // Its roster can only grow with their staff too.
    assert.ok((await admin.put(`/api/schedules/${two.id}`).send({ signatoryIds: [], notes: '', employeeIds: [a.id, b.id, c.id] }).expect(422)).body.error.fields.employeeIds);

    // One sub-department: that one on its own; all of them: the whole department.
    const one = (await admin.post('/api/schedules').send({ ...base, period: 2, name: 'Ward only', subDepartmentIds: [ward.id], employeeIds: [c.id] }).expect(201)).body.data;
    assert.deepEqual([one.departmentId, one.subDepartmentIds], [ward.id, []]);
    const all = (await admin.post('/api/presets').send({ name: 'All', departmentId: nursing.id, subDepartmentIds: [icu.id, er.id, ward.id], employeeIds: [d.id] }).expect(201)).body.data;
    assert.deepEqual([all.departmentId, all.subDepartmentIds], [nursing.id, []]);
    // Only the department's own sub-departments.
    const stray = await admin.post('/api/presets').send({ name: 'Stray', departmentId: nursing.id, subDepartmentIds: [icu.id, accounting.id], employeeIds: [a.id] }).expect(422);
    assert.ok(stray.body.error.fields.subDepartmentIds);
    // A department can't be deleted while a schedule names it.
    await Employee.updateMany({ departmentId: icu.id }, { $set: { departmentId: nursing.id } });
    await admin.delete(`/api/departments/${icu.id}`).expect(409);
  });
});

describe('version history', () => {
  it('keeps a version per save, with who and what changed; one Save is one version; delete clears them', async () => {
    const models = await import('../src/models/index.js');
    const { recordScheduleVersion } = await import('../src/services/scheduleService.js');
    const created = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    assert.ok(created.createdAt && created.updatedAt, 'a schedule says when it was created and saved');
    const versionsOf = async () => (await admin.get(`/api/schedules/${created.id}/versions`).expect(200)).body.data;

    let versions = await versionsOf();
    assert.equal(versions.length, 1);
    assert.equal(versions[0].action, 'created');
    assert.ok(versions[0].by.name);
    assert.equal(versions[0].snapshot, undefined, 'the list leaves the snapshots out');

    const [a, b] = created.employeeIds;
    const shifts = [
      { employeeId: a, date: '2026-01-05', code: 'D' },
      { employeeId: b, date: '2026-01-05', code: 'D' },
    ];
    await admin.put(`/api/schedules/${created.id}/shifts`).send({ shifts }).expect(200);
    versions = await versionsOf();
    assert.equal(versions.length, 2);
    assert.deepEqual(versions[0].changes, ['2 shifts changed']);

    // The same person saving again moments later: still one version, its changes from the one before.
    await admin.put(`/api/schedules/${created.id}`).send({ signatoryIds: [], notes: 'Bring IDs', name: 'Day Crew A' }).expect(200);
    versions = await versionsOf();
    assert.equal(versions.length, 2);
    assert.deepEqual(versions[0].changes, ['Renamed "Day Crew" to "Day Crew A"', '2 shifts changed', 'Notes changed']);

    // Later on: a save with nothing changed adds no version; a change does.
    const record = await models.Schedule.findById(created.id);
    await recordScheduleVersion(record, null, 'saved', new Date(Date.now() + 60 * 1000));
    assert.equal((await versionsOf()).length, 2);
    await models.Shift.deleteMany({ employeeId: b });
    await recordScheduleVersion(record, null, 'saved', new Date(Date.now() + 120 * 1000));
    versions = await versionsOf();
    assert.equal(versions.length, 3);
    assert.deepEqual(versions[0].changes, ['1 shift changed']);

    // One version, with the schedule as it then stood — and only through its own schedule.
    const second = (await admin.get(`/api/schedules/${created.id}/versions/${versions[1].id}`).expect(200)).body.data;
    assert.equal(second.snapshot.name, 'Day Crew A');
    assert.equal(second.snapshot.shifts.length, 2);
    const other = (await admin.post('/api/schedules').send(schedule({ name: 'Other', employeeIds: [members[2].id] })).expect(201)).body.data;
    await admin.get(`/api/schedules/${other.id}/versions/${versions[1].id}`).expect(404);

    await admin.delete(`/api/schedules/${created.id}`).expect(204);
    assert.equal(await models.ScheduleVersion.countDocuments({ scheduleId: created.id }), 0);
  });
});

describe('scheduling departments', () => {
  it("put an employee on another department's schedules and presets too; deleting it takes it off", async () => {
    const departments = (await admin.get('/api/departments')).body.data;
    const offices = departments.find((d) => d.name === 'Offices');
    const [clerk, other] = (await admin.get(`/api/employees?department=${offices.id}`)).body.data.filter((e) => e.status === 'Active');

    // Only their own department yet.
    await admin.post('/api/schedules').send(schedule({ employeeIds: [clerk.id] })).expect(422);

    const full = (await admin.get(`/api/employees/${clerk.id}`)).body.data;
    const saved = (await admin.put(`/api/employees/${clerk.id}`).send({ ...full, scheduleDepartmentIds: [accounting.id, offices.id] }).expect(200)).body.data;
    assert.deepEqual(saved.scheduleDepartmentIds, [accounting.id], 'their own department is never listed — it always counts');
    assert.equal(saved.departmentId, offices.id, 'their department stays');

    const created = (await admin.post('/api/schedules').send(schedule({ employeeIds: [members[0].id, clerk.id] })).expect(201)).body.data;
    assert.deepEqual(created.employeeIds, [members[0].id, clerk.id]);
    await admin.post('/api/presets').send({ name: 'Mixed', departmentId: accounting.id, employeeIds: [clerk.id] }).expect(201);
    // Others of Offices still can't.
    await admin.post('/api/schedules').send(schedule({ name: 'Other', period: 2, employeeIds: [other.id] })).expect(422);

    // A deleted department leaves their list.
    const spare = (await admin.post('/api/departments').send({ name: 'Spare', parentId: '' }).expect(201)).body.data;
    await admin.put(`/api/employees/${clerk.id}`).send({ ...saved, scheduleDepartmentIds: [accounting.id, spare.id] }).expect(200);
    await admin.delete(`/api/departments/${spare.id}`).expect(204);
    assert.deepEqual((await admin.get(`/api/employees/${clerk.id}`)).body.data.scheduleDepartmentIds, [accounting.id]);
  });
});

describe('past months', () => {
  it('are locked unless the user may unlock past schedules (Admins always may); only Admins create there', async () => {
    await admin.put('/api/access-matrix').send({ matrix: { User: { schedule: { view: true, add: true, edit: true, delete: true } } } }).expect(200);
    const past = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data; // January 2026: a past month
    const shifts = { shifts: [{ employeeId: members[0].id, date: '2026-01-02', code: 'AM' }] };
    const user = await ctx.signIn('user');

    const refused = await user.put(`/api/schedules/${past.id}/shifts`).send(shifts).expect(403);
    assert.match(refused.body.error.message, /locked/);
    await user.delete(`/api/schedules/${past.id}`).expect(403);
    await user.post('/api/schedules').send(schedule({ period: 2, employeeIds: [members[2].id] })).expect(403);

    // The current month and later need no unlocking.
    const now = new Date();
    await user.post('/api/schedules').send(schedule({ year: now.getFullYear(), month: now.getMonth(), employeeIds: [members[2].id] })).expect(201);

    // Ticking "Can unlock past schedules" on the Users page opens past months up, from the next request.
    const account = (await admin.get('/api/users')).body.data.find((u) => u.username === 'user');
    assert.equal(account.canUnlockPastSchedules, false);
    await admin.put(`/api/users/${account.id}`).send({ ...account, password: '', canUnlockPastSchedules: true }).expect(200);
    await user.put(`/api/schedules/${past.id}/shifts`).send(shifts).expect(200);
    // …but creating a schedule for a past month stays Admin-only.
    const create = await user.post('/api/schedules').send(schedule({ period: 2, employeeIds: [members[2].id] })).expect(403);
    assert.match(create.body.error.message, /Only an Admin/);
    await user.delete(`/api/schedules/${past.id}`).expect(204);
  });

  it('keeps the flag only for non-Admins, who never need it', async () => {
    const created = await admin
      .post('/api/users')
      .send({ name: 'Ad Min', username: 'admin2', password: 'Tidal-Lantern-42', role: 'Admin', canUnlockPastSchedules: true })
      .expect(201);
    assert.equal(created.body.data.canUnlockPastSchedules, false);
  });
});

describe('schedule details', () => {
  it('updates signatories and notes after creation, with the same signatory rules', async () => {
    const created = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    assert.equal(created.notes, '');

    // Nobody can sign until their position allows it.
    const signer = members[0];
    const refused = await admin.put(`/api/schedules/${created.id}`).send({ signatoryIds: [signer.id], notes: '' }).expect(422);
    assert.ok(refused.body.error.fields.signatoryIds);
    const position = (await admin.get('/api/positions')).body.data.find((p) => p.name === signer.position);
    await admin.put(`/api/positions/${position.id}`).send({ ...position, canSign: true }).expect(200);

    const body = { signatoryIds: [signer.id], notes: '  Holiday duty on the 25th.  ' };
    const updated = (await admin.put(`/api/schedules/${created.id}`).send(body).expect(200)).body.data;
    assert.deepEqual(updated.signatoryIds, [signer.id]);
    assert.equal(updated.notes, 'Holiday duty on the 25th.');
    assert.equal((await admin.get(`/api/schedules/${created.id}`)).body.data.notes, 'Holiday duty on the 25th.');

    const tooLong = await admin.put(`/api/schedules/${created.id}`).send({ signatoryIds: [], notes: 'x'.repeat(1001) }).expect(422);
    assert.ok(tooLong.body.error.fields.notes);
  });

  it('can be renamed, to a name nobody else has in its half', async () => {
    const [a, b] = members;
    const first = (await admin.post('/api/schedules').send(schedule({ name: 'Ward A', employeeIds: [a.id] })).expect(201)).body.data;
    const second = (await admin.post('/api/schedules').send(schedule({ name: 'Ward B', employeeIds: [b.id] })).expect(201)).body.data;
    const details = { signatoryIds: [], notes: '' };
    const renamed = (await admin.put(`/api/schedules/${second.id}`).send({ ...details, name: '  Ward C ' }).expect(200)).body.data;
    assert.equal(renamed.name, 'Ward C');
    assert.ok((await admin.put(`/api/schedules/${second.id}`).send({ ...details, name: 'ward a' }).expect(422)).body.error.fields.name);
    assert.ok((await admin.put(`/api/schedules/${second.id}`).send({ ...details, name: ' ' }).expect(422)).body.error.fields.name);
    await admin.put(`/api/schedules/${first.id}`).send({ ...details, name: 'Ward A' }).expect(200); // its own name again
    assert.equal((await admin.put(`/api/schedules/${second.id}`).send(details).expect(200)).body.data.name, 'Ward C', 'no name: kept');
  });
});

describe('changing a schedule after creation', () => {
  it('adds and removes employees: the removed lose their shifts in the period, the rules still apply', async () => {
    const [a, b, c] = members;
    const created = (await admin.post('/api/schedules').send(schedule({ employeeIds: [a.id, b.id] })).expect(201)).body.data;
    await admin
      .put(`/api/schedules/${created.id}/shifts`)
      .send({ shifts: [{ employeeId: a.id, date: '2026-01-03', code: 'N' }, { employeeId: b.id, date: '2026-01-04', code: 'N' }] })
      .expect(200);

    const details = { signatoryIds: [], notes: '' };
    const updated = (await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [a.id, c.id] }).expect(200)).body.data;
    assert.deepEqual(updated.employeeIds, [a.id, c.id]);
    const shifts = (await admin.get('/api/shifts?from=2026-01-01&to=2026-01-15')).body.data;
    assert.deepEqual(shifts, [{ employeeId: a.id, date: '2026-01-03', code: 'N' }]); // b's shift went with b

    assert.ok((await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [] }).expect(422)).body.error.fields.employeeIds);
    const nursing = (await admin.get('/api/departments')).body.data.find((d) => d.name === 'Nursing');
    const outsider = (await admin.get(`/api/employees?department=${nursing.id}`)).body.data[0];
    assert.ok((await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [a.id, outsider.id] }).expect(422)).body.error.fields.employeeIds);

    // Someone on another schedule this period can't be added.
    await admin.post('/api/schedules').send(schedule({ name: 'Night Crew', employeeIds: [b.id] })).expect(201);
    assert.ok((await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [a.id, b.id] }).expect(422)).body.error.fields.employeeIds);

    // Leaving employeeIds out keeps the roster.
    assert.deepEqual((await admin.put(`/api/schedules/${created.id}`).send(details).expect(200)).body.data.employeeIds, [a.id, c.id]);

    // A new order is kept as given, and nobody's shifts are touched.
    assert.deepEqual((await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [c.id, a.id] }).expect(200)).body.data.employeeIds, [c.id, a.id]);
    assert.deepEqual((await admin.get('/api/shifts?from=2026-01-01&to=2026-01-15')).body.data, [{ employeeId: a.id, date: '2026-01-03', code: 'N' }]);
  });

  it('keeps its own choice of showing positions, or follows Print Settings (null)', async () => {
    const created = (await admin.post('/api/schedules').send(schedule()).expect(201)).body.data;
    assert.equal(created.showPositions, null);
    const details = { signatoryIds: [], notes: '' };
    assert.equal((await admin.put(`/api/schedules/${created.id}`).send({ ...details, showPositions: false }).expect(200)).body.data.showPositions, false);
    assert.equal((await admin.put(`/api/schedules/${created.id}`).send(details).expect(200)).body.data.showPositions, false);
    assert.equal((await admin.put(`/api/schedules/${created.id}`).send({ ...details, showPositions: null }).expect(200)).body.data.showPositions, null);
    assert.equal((await admin.get('/api/settings/print')).body.data.showPositions, true);
  });
});

describe('rows kept on a schedule', () => {
  it("keeps each employee's ID, name and position from when they were put on it", async () => {
    const { Employee } = await import('../src/models/index.js');
    const [a, b, c] = members;
    const created = (await admin.post('/api/schedules').send(schedule({ employeeIds: [a.id, b.id] })).expect(201)).body.data;
    const lineA = created.employeeLines.find((l) => l.employeeId === a.id);
    assert.deepEqual(created.employeeLines.map((l) => l.employeeId), [a.id, b.id]);
    assert.equal(lineA.idNo, a.idNo);
    assert.equal(lineA.position, a.position);

    // Later the employee is renamed, re-numbered and moved: the schedule keeps its row...
    await Employee.updateOne({ _id: a.id }, { $set: { firstName: 'Renamed', name: 'Renamed Person', idNo: 'E-NEW', position: 'Elsewhere' } });
    const details = { signatoryIds: [], notes: '' };
    // ...through a reorder and someone added (who gets a row as of now).
    const updated = (await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [b.id, a.id, c.id] }).expect(200)).body.data;
    assert.deepEqual(updated.employeeLines.map((l) => l.employeeId), [b.id, a.id, c.id]);
    assert.deepEqual(updated.employeeLines[1], lineA);
    assert.equal(updated.employeeLines[2].idNo, c.idNo);

    // Taken off: their row goes with them.
    const removed = (await admin.put(`/api/schedules/${created.id}`).send({ ...details, employeeIds: [b.id, c.id] }).expect(200)).body.data;
    assert.deepEqual(removed.employeeLines.map((l) => l.employeeId), [b.id, c.id]);
  });

  it('takes every row again on request, for Admins only', async () => {
    const { Employee } = await import('../src/models/index.js');
    const [a, b] = members;
    const created = (await admin.post('/api/schedules').send(schedule({ month: 11, employeeIds: [a.id, b.id] })).expect(201)).body.data;
    await Employee.updateOne({ _id: a.id }, { $set: { idNo: 'E-RENUMBERED' } });
    const details = { signatoryIds: [], notes: '', refreshEmployeeLines: true };

    // Someone who may edit schedules, but isn't an Admin.
    const { Role } = await import('../src/models/index.js');
    await Role.updateOne({ name: 'Human Resource' }, { $set: { 'privileges.schedule': { view: true, add: true, edit: true, delete: true } } });
    const hr = await ctx.signIn('hr', 'hr12345');
    const refused = await hr.put(`/api/schedules/${created.id}`).send(details).expect(403);
    assert.match(refused.body.error.message, /Only Admins/);
    const refreshed = (await admin.put(`/api/schedules/${created.id}`).send(details).expect(200)).body.data;
    assert.equal(refreshed.employeeLines[0].idNo, 'E-RENUMBERED');
  });

  it('takes the signatories again with the rows', async () => {
    const { Employee, Position } = await import('../src/models/index.js');
    const [a, b] = members;
    await Position.updateOne({ name: a.position }, { $set: { canSign: true } });
    const created = (await admin.post('/api/schedules').send(schedule({ month: 11, employeeIds: [a.id, b.id], signatoryIds: [a.id] })).expect(201)).body.data;
    const signs = (lines) => lines.some((line) => /zebedee/i.test(line.name));
    assert.ok(!signs(created.signatories));
    await Employee.updateOne({ _id: a.id }, { $set: { firstName: 'Zebedee', name: `Zebedee ${a.lastName ?? ''}`.trim() } });
    // Saving the notes keeps the lines it was made with; updating names and positions takes them again.
    const kept = (await admin.put(`/api/schedules/${created.id}`).send({ signatoryIds: [a.id], notes: 'x' }).expect(200)).body.data;
    assert.ok(!signs(kept.signatories));
    const refreshed = (await admin.put(`/api/schedules/${created.id}`).send({ signatoryIds: [a.id], notes: 'x', refreshEmployeeLines: true }).expect(200)).body.data;
    assert.ok(signs(refreshed.signatories));
  });
});

describe('weekend shifts from positions', () => {
  it("fills a new schedule's weekends with the position's shift, for holders who have that code", async () => {
    const { Employee, Position, ShiftCode } = await import('../src/models/index.js');
    const [a, b] = members;
    const off = await ShiftCode.findOne({ code: 'OFF' }).lean();
    const position = await Position.findOne({ name: a.position }).lean();

    // Days without a shift are refused; a leave-using shift too.
    const put = (fields) => admin.put(`/api/positions/${position._id}`).send({ ...position, departmentId: String(position.departmentId), salaryClassificationId: position.salaryClassificationId ? String(position.salaryClassificationId) : '', ...fields });
    assert.ok((await put({ weekendDays: ['sat', 'sun'], weekendShiftCodeId: '' }).expect(422)).body.error.fields.weekendShiftCodeId);
    const leave = await ShiftCode.findOne({ consumesLeaveCredit: true }).lean();
    if (leave) assert.ok((await put({ weekendDays: ['sat'], weekendShiftCodeId: String(leave._id) }).expect(422)).body.error.fields.weekendShiftCodeId);
    const saved = (await put({ weekendDays: ['sun', 'sat'], weekendShiftCodeId: String(off._id) }).expect(200)).body.data;
    assert.deepEqual(saved.weekendDays, ['sat', 'sun']);

    await Employee.updateOne({ _id: a.id }, { $addToSet: { shiftCodeIds: off._id } });
    await Employee.updateOne({ _id: b.id }, { $pull: { shiftCodeIds: off._id } }); // b can't be given OFF
    await Employee.updateOne({ _id: b.id }, { $set: { position: a.position } });

    // December 1–15, 2026: Sat 5, Sun 6, Sat 12, Sun 13.
    await admin.post('/api/schedules').send(schedule({ month: 11, employeeIds: [a.id, b.id] })).expect(201);
    const shifts = (await admin.get('/api/shifts?from=2026-12-01&to=2026-12-15')).body.data;
    assert.deepEqual(
      shifts.filter((s) => s.employeeId === a.id).map((s) => [s.date, s.code]),
      [['2026-12-05', 'OFF'], ['2026-12-06', 'OFF'], ['2026-12-12', 'OFF'], ['2026-12-13', 'OFF']]
    );
    assert.equal(shifts.filter((s) => s.employeeId === b.id).length, 0);

    // OFF made for b's department: b gets it too, without having it on their own list.
    await ShiftCode.updateOne({ _id: off._id }, { $set: { departmentIds: [b.departmentId] } });
    await admin.post('/api/schedules').send(schedule({ month: 11, period: 2, employeeIds: [b.id] })).expect(201);
    const later = (await admin.get('/api/shifts?from=2026-12-16&to=2026-12-31')).body.data;
    assert.deepEqual(
      later.filter((s) => s.employeeId === b.id).map((s) => s.date),
      ['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27']
    );
  });
});
