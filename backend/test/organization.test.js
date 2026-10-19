import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

let ctx;
let admin;
const byName = async (path, name) => (await admin.get(path)).body.data.find((r) => r.name === name);

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn();
});

describe('departments', () => {
  it('lists each main department followed by its sub-departments, with "" for no parent', async () => {
    const names = (await admin.get('/api/departments')).body.data.map((d) => d.name);
    assert.deepEqual(names.slice(2, 6), ['Nursing', 'ICU', 'ER', 'Ward']);
    const nursing = await byName('/api/departments', 'Nursing');
    assert.equal(nursing.parentId, '');
  });

  it('creates a sub-department right after its parent group', async () => {
    const offices = await byName('/api/departments', 'Offices');
    await admin.post('/api/departments').send({ name: 'Records', parentId: offices.id }).expect(201);
    const names = (await admin.get('/api/departments')).body.data.map((d) => d.name);
    assert.equal(names[names.indexOf('Offices') + 1], 'Records');
  });

  it('validates names (required, unique case-insensitively) and parents (one level only)', async () => {
    assert.ok((await admin.post('/api/departments').send({ name: ' ' }).expect(422)).body.error.fields.name);
    assert.equal((await admin.post('/api/departments').send({ name: 'nursing' }).expect(422)).body.error.fields.name, 'That name is already in the list.');
    const icu = await byName('/api/departments', 'ICU');
    assert.ok((await admin.post('/api/departments').send({ name: 'Sub-sub', parentId: icu.id }).expect(422)).body.error.fields.parentId);
  });

  it('refuses to delete a department still in use (409) and deletes an unused one (204)', async () => {
    const nursing = await byName('/api/departments', 'Nursing');
    const conflict = await admin.delete(`/api/departments/${nursing.id}`).expect(409);
    assert.equal(conflict.body.error.code, 'CONFLICT');
    const temp = (await admin.post('/api/departments').send({ name: 'Temporary' }).expect(201)).body.data;
    await admin.delete(`/api/departments/${temp.id}`).expect(204);
    await admin.delete(`/api/departments/${temp.id}`).expect(404);
  });
});

describe('positions and statuses', () => {
  it('renaming a position renames it on every employee holding it', async () => {
    const staffNurse = await byName('/api/positions', 'Staff Nurse');
    await admin.put(`/api/positions/${staffNurse.id}`).send({ ...staffNurse, name: 'Registered Nurse' }).expect(200);
    assert.equal((await admin.get('/api/employees?search=Registered Nurse')).body.pagination.total, 6);
    assert.equal((await admin.get('/api/employees?search=Staff Nurse')).body.pagination.total, 0);
  });

  it('refuses to delete a position or status that is still held, or a protected status', async () => {
    const accountant = await byName('/api/positions', 'Accountant');
    await admin.delete(`/api/positions/${accountant.id}`).expect(409);
    const active = await byName('/api/statuses', 'Active');
    assert.match((await admin.delete(`/api/statuses/${active.id}`).expect(409)).body.error.message, /built in/);
    const trainee = await byName('/api/statuses', 'Trainee');
    await admin.delete(`/api/statuses/${trainee.id}`).expect(204);
  });

  it('validates references and enums', async () => {
    const res = await admin
      .post('/api/positions')
      .send({ name: 'Porter', departmentId: '64b7f0c2a1b2c3d4e5f60718', salaryClassificationId: 'bad' })
      .expect(422);
    assert.ok(res.body.error.fields.salaryClassificationId);
    assert.ok((await admin.post('/api/statuses').send({ name: 'On Leave', color: 'neon' }).expect(422)).body.error.fields.color);
  });

  it('keeps a designation level: Head, Unit Head, Level II or (by default) Level I', async () => {
    const departmentId = (await admin.get('/api/departments')).body.data[0].id;
    const porter = (await admin.post('/api/positions').send({ name: 'Porter', departmentId, authorityLevel: 'level2' }).expect(201)).body.data;
    assert.equal(porter.authorityLevel, 'level2');
    const none = (await admin.post('/api/positions').send({ name: 'Runner', departmentId }).expect(201)).body.data;
    assert.equal(none.authorityLevel, 'level1');
    for (const authorityLevel of [1, 'boss', 'Head', 'regular']) {
      assert.ok((await admin.post('/api/positions').send({ name: 'Bad', departmentId, authorityLevel }).expect(422)).body.error.fields.authorityLevel);
    }
  });

  it('salary classifications validate amounts and refuse deletion while used', async () => {
    assert.ok((await admin.post('/api/salary-classifications').send({ name: 'X', amount: -5 }).expect(422)).body.error.fields.amount);
    const minimum = await byName('/api/salary-classifications', 'Minimum Salary');
    await admin.delete(`/api/salary-classifications/${minimum.id}`).expect(409);
  });

  it('salary classifications keep an optional fixed daily rate', async () => {
    const created = (await admin.post('/api/salary-classifications').send({ name: 'Day Rate Tier', amount: 18000, dailyRate: 695.5 }).expect(201)).body.data;
    assert.equal(created.dailyRate, 695.5);
    const unset = (await admin.post('/api/salary-classifications').send({ name: 'No Day Rate', amount: 15000 }).expect(201)).body.data;
    assert.equal(unset.dailyRate, 0);
    const edited = (await admin.put(`/api/salary-classifications/${created.id}`).send({ name: 'Day Rate Tier', amount: 18000, dailyRate: 700 }).expect(200)).body.data;
    assert.equal(edited.dailyRate, 700);
    assert.ok((await admin.post('/api/salary-classifications').send({ name: 'Y', amount: 1, dailyRate: -1 }).expect(422)).body.error.fields.dailyRate);
  });
});

describe('shift codes', () => {
  it('creates with a unique code; no department link', async () => {
    const shift = { name: 'Late shift', code: 'lt', background: '#ffffff', color: '#000000', group: 'present', period: 'pm', value: 1, ranges: [{ id: 'r1', start: '15:00', end: '23:00' }] };
    const created = await admin.post('/api/shift-codes').send(shift).expect(201);
    assert.equal(created.body.data.code, 'LT');
    assert.ok(!('departments' in created.body.data));
    assert.equal((await admin.post('/api/shift-codes').send({ ...shift, code: 'am' }).expect(422)).body.error.fields.code, 'Code already in use');
    assert.deepEqual(created.body.data.groups, ['present'], 'the one group an older client sends');
    const bad = await admin.post('/api/shift-codes').send({ ...shift, code: 'X2', groups: ['present', 'nope'], ranges: [{ id: 'r', start: '25:00', end: 'x' }] }).expect(422);
    assert.ok(bad.body.error.fields['groups.1'] && bad.body.error.fields['ranges.0.start']);
  });

  it('counts toward several totals, and has times per department', async () => {
    const departments = (await admin.get('/api/departments')).body.data;
    const nursing = departments.find((d) => d.name === 'Nursing');
    const spare = (await admin.post('/api/departments').send({ name: 'Annex', parentId: '' }).expect(201)).body.data;
    const shift = {
      name: 'Split', code: 'SPX', groups: ['present', 'onCall', 'present'], value: 1,
      ranges: [{ id: 'r1', start: '07:00', end: '15:00', departmentIds: [nursing.id, spare.id] }, { id: 'r2', start: '08:00', end: '17:00' }],
    };
    const created = (await admin.post('/api/shift-codes').send(shift).expect(201)).body.data;
    assert.deepEqual(created.groups, ['present', 'onCall']);
    assert.deepEqual(created.ranges.map((r) => r.departmentIds), [[nursing.id, spare.id], []]);
    const unknown = await admin.post('/api/shift-codes').send({ ...shift, code: 'SPY', ranges: [{ id: 'r', start: '07:00', end: '15:00', departmentIds: ['0123456789abcdef01234567'] }] }).expect(422);
    assert.ok(unknown.body.error.fields['ranges.0.departmentIds']);
    await admin.delete(`/api/departments/${spare.id}`).expect(204);
    const after = (await admin.get('/api/shift-codes')).body.data.find((c) => c.id === created.id);
    assert.deepEqual(after.ranges[0].departmentIds, [nursing.id], 'a deleted department leaves the times');
  });

  it('can be for whole departments: checked on save, and dropped when a department is deleted', async () => {
    const shift = { name: 'Float shift', code: 'FL', group: 'present', value: 1, ranges: [] };
    const departments = (await admin.get('/api/departments')).body.data;
    const nursing = departments.find((d) => d.name === 'Nursing');
    const created = (await admin.post('/api/shift-codes').send({ ...shift, departmentIds: [nursing.id, nursing.id] }).expect(201)).body.data;
    assert.deepEqual(created.departmentIds, [nursing.id], 'each department once');
    assert.ok(!('allEmployees' in created));
    const unknown = await admin.post('/api/shift-codes').send({ ...shift, code: 'FL2', departmentIds: ['0123456789abcdef01234567'] }).expect(422);
    assert.ok(unknown.body.error.fields.departmentIds);
    assert.ok((await admin.post('/api/shift-codes').send({ ...shift, code: 'FL3', departmentIds: ['nope'] }).expect(422)).body.error.fields['departmentIds.0']);

    const spare = (await admin.post('/api/departments').send({ name: 'Annex', parentId: '' }).expect(201)).body.data;
    await admin.put(`/api/shift-codes/${created.id}`).send({ ...created, departmentIds: [nursing.id, spare.id] }).expect(200);
    await admin.delete(`/api/departments/${spare.id}`).expect(204);
    const after = (await admin.get('/api/shift-codes')).body.data.find((c) => c.id === created.id);
    assert.deepEqual(after.departmentIds, [nursing.id]);
  });

  it('are assigned per employee: seeded from their department, editable, removed when the code is deleted', async () => {
    const codes = (await admin.get('/api/shift-codes')).body.data;
    const byCode = (code) => codes.find((c) => c.code === code);
    // The sample data gives each employee their department's codes: a driver has driver-only D-OC, an accountant doesn't.
    const driver = (await admin.get('/api/employees?search=Driver&limit=1')).body.data[0];
    const accountant = (await admin.get('/api/employees?search=Accountant&limit=1')).body.data[0];
    assert.ok(driver.shiftCodeIds.includes(byCode('D-OC').id));
    assert.ok(!accountant.shiftCodeIds.includes(byCode('D-OC').id));
    assert.ok(accountant.shiftCodeIds.includes(byCode('AM').id));

    // (Times not sent: a code new to them comes with all its times; see the next test.)
    const { shiftRanges: _ranges, ...full } = (await admin.get(`/api/employees/${accountant.id}`)).body.data;
    // Not sent: unchanged.
    const { shiftCodeIds: _omit, ...withoutCodes } = full;
    assert.deepEqual((await admin.put(`/api/employees/${full.id}`).send(withoutCodes).expect(200)).body.data.shiftCodeIds, full.shiftCodeIds);
    // Replaced; unknown ids are refused.
    const two = [byCode('AM').id, byCode('D-OC').id];
    assert.deepEqual((await admin.put(`/api/employees/${full.id}`).send({ ...full, shiftCodeIds: two }).expect(200)).body.data.shiftCodeIds, two);
    const unknown = await admin.put(`/api/employees/${full.id}`).send({ ...full, shiftCodeIds: ['0123456789abcdef01234567'] }).expect(422);
    assert.ok(unknown.body.error.fields.shiftCodeIds);

    // Deleting a code takes it off everyone.
    await admin.delete(`/api/shift-codes/${byCode('D-OC').id}`).expect(204);
    assert.deepEqual((await admin.get(`/api/employees/${full.id}`)).body.data.shiftCodeIds, [byCode('AM').id]);
  });

  it('employees pick time ranges of their codes; editing a code keeps them in step', async () => {
    const codes = (await admin.get('/api/shift-codes')).body.data;
    const am = codes.find((c) => c.code === 'AM'); // two ranges in the sample data
    const off = codes.find((c) => c.code === 'OFF'); // none
    assert.equal(am.ranges.length, 2);
    const accountant = (await admin.get('/api/employees?search=Accountant&limit=1')).body.data[0];
    const full = (await admin.get(`/api/employees/${accountant.id}`)).body.data;
    // Seeded with every range of their codes.
    const amRanges = full.shiftRanges.filter((r) => r.shiftCodeId === am.id).map((r) => r.rangeId);
    assert.deepEqual(amRanges.sort(), am.ranges.map((r) => r.id).sort());

    const put = (shiftCodeIds, shiftRanges) => admin.put(`/api/employees/${full.id}`).send({ ...full, shiftCodeIds, shiftRanges });
    // One range of AM only.
    const one = [{ shiftCodeId: am.id, rangeId: am.ranges[1].id }];
    assert.deepEqual((await put([am.id, off.id], one).expect(200)).body.data.shiftRanges, one);
    // A code with ranges needs at least one; unknown times are refused; times of codes they don't have are dropped.
    assert.match((await put([am.id], []).expect(422)).body.error.fields.shiftRanges, /AM/);
    assert.ok((await put([am.id], [{ shiftCodeId: am.id, rangeId: 'nope' }]).expect(422)).body.error.fields.shiftRanges);
    assert.deepEqual((await put([off.id], one).expect(200)).body.data.shiftRanges, []);
    await put([am.id, off.id], one).expect(200);

    // Removing that range from AM: the employee falls back to AM's remaining range.
    await admin.put(`/api/shift-codes/${am.id}`).send({ ...am, ranges: [am.ranges[0]] }).expect(200);
    const after = (await admin.get(`/api/employees/${full.id}`)).body.data;
    assert.deepEqual(after.shiftRanges, [{ shiftCodeId: am.id, rangeId: am.ranges[0].id }]);
  });
});

describe('positions in several departments', () => {
  it('belong to each, are offered there, and lose a deleted one unless it was their only one', async () => {
    const departments = (await admin.get('/api/departments')).body.data;
    const [a, b] = departments.filter((d) => !d.parentId);
    const both = (await admin.post('/api/positions').send({ name: 'Clerk', departmentIds: [a.id, b.id] }).expect(201)).body.data;
    assert.deepEqual(both.departmentIds, [a.id, b.id]);
    assert.ok((await admin.post('/api/positions').send({ name: 'Nobody', departmentIds: [] }).expect(422)).body.error.fields.departmentIds);

    // A spare department to delete: a position only there keeps it; one also elsewhere just loses it.
    const spare = (await admin.post('/api/departments').send({ name: 'Spare', parentId: '' }).expect(201)).body.data;
    const only = (await admin.post('/api/positions').send({ name: 'Spare only', departmentIds: [spare.id] }).expect(201)).body.data;
    await admin.put(`/api/positions/${both.id}`).send({ ...both, departmentIds: [a.id, b.id, spare.id] }).expect(200);
    await admin.delete(`/api/departments/${spare.id}`).expect(409);
    await admin.delete(`/api/positions/${only.id}`).expect(204);
    await admin.delete(`/api/departments/${spare.id}`).expect(204);
    const kept = (await admin.get('/api/positions')).body.data.find((p) => p.id === both.id);
    assert.deepEqual(kept.departmentIds, [a.id, b.id]);
  });
});
