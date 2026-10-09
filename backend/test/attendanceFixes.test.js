import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

const { AttendanceLog, Employee, Role, Shift, User } = await import('../src/models/index.js');

let ctx;
let admin;

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn();
});

/** An employee with an AM shift on 2026-10-05, and nothing punched for it. */
async function scheduledEmployee() {
  const employee = await Employee.findOne({ idNo: { $nin: ['', null] } }).lean();
  await Shift.create({ employeeId: employee._id, date: '2026-10-05', code: 'AM' });
  return String(employee._id);
}

describe('fixing a missing punch', () => {
  it('records a missing clock-out by hand, with a reason, once per shift; undo removes it', async () => {
    const employeeId = await scheduledEmployee();
    const fix = { employeeId, shiftDate: '2026-10-05', type: 'out', date: '2026-10-05', time: '15:40', reason: 'Device was down; confirmed by head nurse' };

    assert.ok((await admin.post('/api/attendance/fixes').send({ ...fix, reason: ' ' }).expect(422)).body.error.fields.reason);
    assert.ok((await admin.post('/api/attendance/fixes').send({ ...fix, shiftDate: '2026-10-06', date: '2026-10-06' }).expect(400)).body.error.fields.shiftDate);
    const created = (await admin.post('/api/attendance/fixes').send(fix).expect(201)).body.data;
    await admin.post('/api/attendance/fixes').send({ ...fix, time: '15:45' }).expect(409);

    const [punch] = (await admin.get(`/api/attendance?employeeId=${employeeId}`).expect(200)).body.data;
    assert.equal(punch.time, '15:40:00');
    assert.equal(punch.type, 'out');
    assert.equal(punch.source, 'manual');
    assert.equal(punch.override.shiftDate, '2026-10-05');
    assert.equal(punch.override.reason, fix.reason);

    await admin.delete(`/api/attendance/fixes/${created.id}`).expect(204);
    assert.equal((await admin.get(`/api/attendance?employeeId=${employeeId}`).expect(200)).body.data.length, 0);
  });

  it('takes an existing punch past the window as the clock-out; undo puts it back', async () => {
    const employeeId = await scheduledEmployee();
    const late = await AttendanceLog.create({
      deviceSerial: 'SN1', pin: '1', date: '2026-10-05', time: '17:55:00', punchedAt: new Date('2026-10-05T17:55:00'),
      employeeId, type: 'in', source: 'device',
    });
    await admin.post('/api/attendance/fixes').send({ employeeId, shiftDate: '2026-10-05', type: 'out', punchId: String(late._id), reason: 'Stayed for a code blue' }).expect(201);
    let saved = await AttendanceLog.findById(late._id).lean();
    assert.equal(saved.type, 'out');
    assert.equal(saved.override.previousType, 'in');

    await admin.delete(`/api/attendance/fixes/${late._id}`).expect(204);
    saved = await AttendanceLog.findById(late._id).lean();
    assert.equal(saved.type, 'in');
    assert.equal(saved.override, undefined);
  });

  it('is only for Admins and users ticked "Can fix attendance"', async () => {
    const employeeId = await scheduledEmployee();
    await Role.updateOne({ name: 'Human Resource' }, { $set: { 'privileges.attendance': { view: true } } });
    const fix = { employeeId, shiftDate: '2026-10-05', type: 'in', date: '2026-10-05', time: '06:20', reason: 'Forgot to punch in' };

    let hr = await ctx.signIn('hr', 'hr12345');
    assert.match((await hr.post('/api/attendance/fixes').send(fix).expect(403)).body.error.message, /fix attendance/);

    await User.updateOne({ username: 'hr' }, { $set: { canFixAttendance: true } });
    hr = await ctx.signIn('hr', 'hr12345');
    await hr.post('/api/attendance/fixes').send(fix).expect(201);
  });
});
