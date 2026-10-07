import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

let ctx;
let admin;
let departments;
const dept = (name) => departments.find((d) => d.name === name);

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn();
  departments = (await admin.get('/api/departments')).body.data;
});

const grant = (role, privileges) => admin.put('/api/access-matrix').send({ matrix: { [role]: privileges } }).expect(200);

describe('reads follow the access matrix', () => {
  it('a role with no privileges gets only what the always-open dashboard needs', async () => {
    const user = await ctx.signIn('user');

    // The roster is readable, but without address, license number, documents or detailed histories (the ID picture is listed, for avatars).
    const [employee] = (await user.get('/api/employees?limit=1').expect(200)).body.data;
    assert.ok(employee.name && employee.dateOfBirth && employee.departmentId);
    assert.ok(Array.isArray(employee.shiftCodeIds) && Array.isArray(employee.shiftRanges)); // Home's "on duty now"
    for (const hidden of ['address', 'licenseNumber', 'complianceDocs', 'otherAttachments', 'statusHistory', 'leaveCreditHistory']) {
      assert.ok(!(hidden in employee), hidden);
    }

    // Shared data the dashboard uses stays readable.
    for (const path of ['/api/departments', '/api/positions', '/api/statuses', '/api/shift-codes', '/api/schedules', '/api/shifts', '/api/settings/policy']) {
      await user.get(path).expect(200);
    }
    // Page-specific data needs that page's "view".
    await user.get(`/api/employees/${employee.id}`).expect(403);
    for (const path of ['/api/presets', '/api/settings/print', '/api/salary-classifications', '/api/users', '/api/roles']) {
      await user.get(path).expect(403);
    }

    // Only their own row of the access matrix.
    assert.deepEqual(Object.keys((await user.get('/api/access-matrix')).body.data), ['User']);
  });

  it('Employees "view" unlocks full records, single employees and attachments', async () => {
    const upload = await admin.post('/api/files').attach('file', Buffer.from('%PDF-1.4'), { filename: 'a.pdf', contentType: 'application/pdf' });
    const user = await ctx.signIn('user');
    await user.get(`/api/files/${upload.body.data.fileId}`).expect(403);

    await grant('User', { employees: { view: true } });
    const [employee] = (await user.get('/api/employees?limit=1')).body.data;
    assert.ok('address' in employee && 'complianceDocs' in employee);
    await user.get(`/api/employees/${employee.id}`).expect(200);
    await user.get(`/api/files/${upload.body.data.fileId}`).expect(200);
  });

  it('attendance needs its own "view", on top of Employees', async () => {
    const user = await ctx.signIn('user');
    await grant('User', { employees: { view: true } });
    await user.get('/api/attendance').expect(403);
    await user.get('/api/attendance/tracking').expect(403);

    await grant('User', { employees: { view: true }, attendance: { view: true } });
    await user.get('/api/attendance').expect(200);
    await user.get('/api/attendance/tracking').expect(200);
  });

  it('Schedule "view" unlocks presets, a single schedule and print settings', async () => {
    const accounting = dept('Accounting');
    const members = (await admin.get(`/api/employees?department=${accounting.id}`)).body.data;
    const schedule = (await admin.post('/api/schedules').send({ departmentId: accounting.id, year: 2026, month: 0, period: 1, name: 'A', employeeIds: [members[0].id] })).body.data;
    const user = await ctx.signIn('user');
    await user.get(`/api/schedules/${schedule.id}`).expect(403);

    await grant('User', { schedule: { view: true } });
    await user.get(`/api/schedules/${schedule.id}`).expect(200);
    await user.get('/api/presets').expect(200);
    await user.get('/api/settings/print').expect(200);
  });

  it('ID pictures are viewable wherever the name is, other attachments are not', async () => {
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const photo = (await admin.post('/api/files').attach('file', png, { filename: 'me.png', contentType: 'image/png' }).expect(201)).body.data;
    const [first] = (await admin.get('/api/employees?limit=1')).body.data;
    await admin.put(`/api/employees/${first.id}`).send({ ...first, idPicture: photo }).expect(200);

    const user = await ctx.signIn('user'); // no Employees "view"
    const [listed] = (await user.get('/api/employees?limit=1')).body.data;
    assert.equal(listed.idPicture.fileId, photo.fileId); // metadata in the directory view
    const res = await user.get(`/api/employees/${first.id}/photo`).expect(200);
    assert.equal(res.headers['content-type'], 'image/png');
    await user.get(`/api/files/${photo.fileId}`).expect(403); // the generic attachment route stays locked

    const [, second] = (await admin.get('/api/employees?limit=2')).body.data;
    await user.get(`/api/employees/${second.id}/photo`).expect(404); // no photo
  });

  it('refuses a non-image as the ID picture', async () => {
    const pdf = (await admin.post('/api/files').attach('file', Buffer.from('%PDF-1.4'), { filename: 'a.pdf', contentType: 'application/pdf' })).body.data;
    const [first] = (await admin.get('/api/employees?limit=1')).body.data;
    const res = await admin.put(`/api/employees/${first.id}`).send({ ...first, idPicture: pdf }).expect(422);
    assert.ok(res.body.error.fields.idPicture);
  });

  it('Admins and Users managers still see the whole matrix', async () => {
    assert.deepEqual(Object.keys((await admin.get('/api/access-matrix')).body.data).sort(), ['Human Resource', 'User']);
  });
});

describe('reads follow department scope', () => {
  it('a limited user sees only their departments’ schedules, shifts and presets', async () => {
    const nursing = dept('Nursing');
    const icu = dept('ICU');
    const lab = dept('Laboratory');
    const nurses = (await admin.get(`/api/employees?department=${nursing.id}&status=Active`)).body.data;
    const labStaff = (await admin.get(`/api/employees?department=${lab.id}&status=Active`)).body.data;

    // One nurse moves to ICU; a whole-Nursing schedule rosters them, a Laboratory one doesn't.
    const icuNurse = (await admin.put(`/api/employees/${nurses[1].id}`).send({ ...nurses[1], departmentId: icu.id }).expect(200)).body.data;
    const base = { year: 2026, month: 0, period: 1 };
    const nursingSchedule = (await admin.post('/api/schedules').send({ ...base, departmentId: nursing.id, name: 'Nursing', employeeIds: [nurses[0].id, icuNurse.id] }).expect(201)).body.data;
    const labSchedule = (await admin.post('/api/schedules').send({ ...base, departmentId: lab.id, name: 'Lab', employeeIds: [labStaff[0].id] }).expect(201)).body.data;
    await admin.put(`/api/schedules/${nursingSchedule.id}/shifts`).send({ shifts: [{ employeeId: nurses[0].id, date: '2026-01-02', code: 'AM' }, { employeeId: icuNurse.id, date: '2026-01-02', code: 'PM' }] }).expect(200);
    await admin.put(`/api/schedules/${labSchedule.id}/shifts`).send({ shifts: [{ employeeId: labStaff[0].id, date: '2026-01-02', code: 'AM' }] }).expect(200);
    await admin.post('/api/presets').send({ name: 'ICU crew', departmentId: icu.id, employeeIds: [icuNurse.id] }).expect(201);
    await admin.post('/api/presets').send({ name: 'Lab crew', departmentId: lab.id, employeeIds: [labStaff[0].id] }).expect(201);

    // hr: limited to ICU, may view schedules.
    const hr = (await admin.get('/api/users')).body.data.find((u) => u.username === 'hr');
    await admin.put(`/api/users/${hr.id}`).send({ ...hr, password: '', scope: { limited: true, departmentIds: [icu.id] } }).expect(200);
    await grant('Human Resource', { schedule: { view: true } });
    const scoped = await ctx.signIn('hr');

    assert.deepEqual((await scoped.get('/api/schedules')).body.data.map((s) => s.name), ['Nursing']);
    await scoped.get(`/api/schedules/${nursingSchedule.id}`).expect(200);
    await scoped.get(`/api/schedules/${labSchedule.id}`).expect(403);
    assert.deepEqual((await scoped.get('/api/shifts')).body.data, [{ employeeId: icuNurse.id, date: '2026-01-02', code: 'PM' }]);
    assert.equal((await scoped.get(`/api/shifts?employeeId=${labStaff[0].id}`)).body.data.length, 0);
    assert.deepEqual((await scoped.get('/api/presets')).body.data.map((p) => p.name), ['ICU crew']);
    assert.ok((await scoped.get('/api/employees?limit=100')).body.data.every((e) => e.departmentId === icu.id));
  });
});
