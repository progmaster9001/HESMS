import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

const { AttendanceDevice, AttendanceLog, Employee, Shift, ShiftCode } = await import('../src/models/index.js');
const { classifyPunch } = await import('../src/services/attendanceService.js');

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

const SN = 'CQZ7231260001';
const pad = (n) => String(n).padStart(2, '0');
const localKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/** What a device sends: one "PIN<TAB>date time<TAB>status<TAB>verify…" line per punch. */
const attlog = (punches) => punches.map(([pin, when, status = 0]) => `${pin}\t${when}\t${status}\t1\t0\t0\t0`).join('\n');
const upload = (body, serial = SN) =>
  ctx.request().post(`/iclock/cdata?SN=${serial}&table=ATTLOG&Stamp=42`).set('Content-Type', 'text/plain').send(body);

/** The device saying what it's called (its options upload), so it isn't asked (INFO). */
const reportName = (name = 'Front gate') =>
  ctx.request().post(`/iclock/cdata?SN=${SN}&table=options`).set('Content-Type', 'text/plain').send(`~DeviceName=${name},MAC=00:17:61:12:34:56,FirmVer=Ver 8.0`).expect(200, 'OK');

/**
 * The device, connected and checked in. Connected "long ago" (2020), so the dated punches these
 * tests send count as live scans rather than a backlog from before connecting.
 */
async function allowDevice() {
  await ctx.request().get(`/iclock/cdata?SN=${SN}&options=all`).expect(200);
  await reportName();
  const { devices } = (await admin.get('/api/attendance/devices').expect(200)).body.data;
  await admin.put(`/api/attendance/devices/${devices[0].id}`).send({ allowed: true }).expect(200);
  await connectedLongAgo();
}
const connectedLongAgo = () =>
  AttendanceDevice.updateOne({ serialNumber: SN }, { $set: { connectedAt: new Date('2020-01-01T00:00:00'), lastSeenAt: new Date() } });

describe('attendance devices (ADMS push)', () => {
  it('a new device is listed but its punches are refused until allowed', async () => {
    const handshake = await ctx.request().get(`/iclock/cdata?SN=${SN}&options=all&pushver=2.4.1`).expect(200);
    assert.match(handshake.text, new RegExp(`GET OPTION FROM: ${SN}`));
    assert.match(handshake.text, /ATTLOGStamp=None/);
    assert.match(handshake.text, /TransFlag=TransData AttLog/); // attendance only: no fingerprints or photos

    const { devices, server } = (await admin.get('/api/attendance/devices').expect(200)).body.data;
    assert.equal(devices.length, 1);
    assert.equal(devices[0].serialNumber, SN);
    assert.equal(devices[0].allowed, false);
    assert.ok(Array.isArray(server.addresses));

    await upload(attlog([['1', '2026-10-05 06:01:00']])).expect(403);
    assert.equal(await AttendanceLog.countDocuments(), 0);

    await admin.put(`/api/attendance/devices/${devices[0].id}`).send({ allowed: true }).expect(200);
    await connectedLongAgo();
    assert.equal((await upload(attlog([['1', '2026-10-05 06:01:00']])).expect(200)).text, 'OK');
    assert.equal(await AttendanceLog.countDocuments(), 1);
    // Its bookmark is handed back on the next handshake.
    assert.match((await ctx.request().get(`/iclock/cdata?SN=${SN}`)).text, /ATTLOGStamp=42/);

    // Nothing is asked of it on its own once it has said its name: connecting is for live scans
    // (Download data asks for more).
    await reportName();
    await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200, 'OK');
    await ctx.request().get('/iclock/cdata').expect(400); // no serial number
  });

  it('matches the User ID to the ID number and reads in/out from the scheduled shift', async () => {
    await allowDevice();
    const employee = await Employee.findOne({ idNo: '1' });
    const am = await ShiftCode.findOne({ code: 'AM' }).lean(); // 06:00–14:00 and 05:00–13:00
    const night = await ShiftCode.findOne({ code: 'N' }).lean(); // 22:00–06:00
    // They work AM's 06:00–14:00 only.
    employee.shiftRanges = [{ shiftCodeId: am._id, rangeId: am.ranges[0].id }];
    await employee.save();
    await Shift.deleteMany({ employeeId: employee._id, date: { $in: ['2026-10-05', '2026-10-06', '2026-10-07'] } });
    await Shift.create([
      { employeeId: employee._id, date: '2026-10-05', code: 'AM' },
      { employeeId: employee._id, date: '2026-10-06', code: 'N' },
    ]);
    assert.ok(night);

    await upload(
      attlog([
        ['1', '2026-10-05 06:20:00', 1], // in (the device's Out key is ignored when the schedule says), 20 min late
        ['001', '2026-10-05 13:30:00'], // out, 30 min undertime
        ['1', '2026-10-06 21:50:00'], // night shift in, on time
        ['1', '2026-10-07 06:05:00'], // night shift out, the next morning
        ['1', '2026-10-07 12:00:00', 1], // no shift that day: the device's Out key
        ['9999', '2026-10-05 07:00:00'], // nobody's ID number
      ])
    ).expect(200);

    const list = (await admin.get('/api/attendance?from=2026-10-05&to=2026-10-07').expect(200)).body.data;
    const at = (date, time) => list.find((p) => p.date === date && p.time === time);
    assert.deepEqual(
      [at('2026-10-05', '06:20:00')].map((p) => [p.employee.idNo, p.type, p.source, p.shiftCode, p.rangeStart, p.lateMinutes]),
      [['1', 'in', 'schedule', 'AM', '06:00', 20]]
    );
    assert.deepEqual([at('2026-10-05', '13:30:00')].map((p) => [p.type, p.undertimeMinutes]), [['out', 30]]);
    assert.deepEqual([at('2026-10-06', '21:50:00')].map((p) => [p.type, p.shiftCode, p.lateMinutes]), [['in', 'N', 0]]);
    assert.deepEqual([at('2026-10-07', '06:05:00')].map((p) => [p.type, p.shiftCode, p.shiftDate]), [['out', 'N', '2026-10-06']]);
    assert.deepEqual([at('2026-10-07', '12:00:00')].map((p) => [p.type, p.source]), [['out', 'device']]);
    const stranger = list.find((p) => p.pin === '9999');
    assert.equal(stranger.employee, null);

    // Home's clock-in / clock-out times: per shift day (the night shift's out is the next morning's).
    const times = (from, to) => admin.get(`/api/attendance/clock-times?from=${from}&to=${to}`);
    const of = (data, date) => data.find((t) => t.employeeId === String(employee._id) && t.date === date);
    const days56 = (await times('2026-10-05', '2026-10-06').expect(200)).body.data;
    assert.deepEqual(of(days56, '2026-10-05'), {
      employeeId: String(employee._id),
      date: '2026-10-05',
      clockIn: { date: '2026-10-05', time: '06:20', lateMinutes: 20 },
      clockOut: { date: '2026-10-05', time: '13:30' },
    });
    const days67 = (await times('2026-10-06', '2026-10-07').expect(200)).body.data;
    assert.deepEqual([of(days67, '2026-10-06').clockIn.time, of(days67, '2026-10-06').clockOut], ['21:50', { date: '2026-10-07', time: '06:05' }]);
    assert.deepEqual([of(days67, '2026-10-07').clockIn, of(days67, '2026-10-07').clockOut.time], [null, '12:00']);
    await times('2026-10-05', '2026-10-07').expect(400); // more than 2 days

    // Only for roles given it (or Attendance): not the User role by default.
    const user = await ctx.signIn('user');
    await user.get('/api/attendance/clock-times?from=2026-10-05&to=2026-10-06').expect(403);
    const matrix = (await admin.get('/api/access-matrix')).body.data;
    matrix.User = { ...matrix.User, homeClockTimes: { view: true } };
    await admin.put('/api/access-matrix').send({ matrix }).expect(200);
    await user.get('/api/attendance/clock-times?from=2026-10-05&to=2026-10-06').expect(200);
    await user.get('/api/attendance?from=2026-10-05').expect(403); // still not the punches themselves

    // Devices resend what they aren't sure was received: stored once.
    await upload(attlog([['1', '2026-10-05 06:20:00', 1]])).expect(200);
    assert.equal(await AttendanceLog.countDocuments(), 6);
  });

  it('announces only punches that just happened, and lists the ones after a given punch', async () => {
    await allowDevice();
    const now = new Date();
    const old = new Date(now.getTime() - 3 * 60 * 60 * 1000);
    await upload(attlog([['2', `${localKey(old)} ${localTime(old)}`]])).expect(200);
    const [first] = (await admin.get('/api/attendance?limit=1').expect(200)).body.data;
    assert.equal(first.live, false); // an old punch uploaded late

    await upload(attlog([['2', `${localKey(now)} ${localTime(now)}`]])).expect(200);
    const newer = (await admin.get(`/api/attendance?after=${first.id}`).expect(200)).body.data;
    assert.equal(newer.length, 1);
    assert.equal(newer[0].live, true);
    assert.equal(newer[0].employee.idNo, '2');

    await admin.get('/api/attendance?after=nope').expect(400);
    // Tracking began with the first punch received.
    assert.equal((await admin.get('/api/attendance/tracking').expect(200)).body.data.since, localKey(old));
  });

  it('punches are for roles that may view employees; devices for Configuration', async () => {
    const user = await ctx.signIn('user');
    await user.get('/api/attendance').expect(403);
    await user.get('/api/attendance/devices').expect(403);
    await user.get('/api/attendance/tracking').expect(403);
    await ctx.request().get('/api/attendance').expect(401);
  });

  it('a clock-in only counts from the clock-in window before the start', () => {
    const code = { _id: 'am', code: 'AM', ranges: [{ id: 'r1', start: '06:00', end: '14:00' }] };
    const policy = { lateGraceMinutes: 15, undertimeGraceMinutes: 15, clockInWindowMinutes: 60, clockOutWindowMinutes: 60 };
    const read = (time, deviceStatus = 1) =>
      classifyPunch({
        date: '2026-10-05',
        time,
        deviceStatus,
        employee: { shiftRanges: [] },
        shifts: [{ date: '2026-10-05', code: 'AM' }],
        codesByCode: new Map([['AM', code]]),
        policy,
      });
    assert.deepEqual([read('05:00:00').type, read('05:00:00').source], ['in', 'schedule']);
    assert.equal(read('04:59:00').source, 'device'); // too early for the window: the device's key
    assert.equal(read('06:15:00').lateMinutes, 0); // within the grace period
    assert.equal(read('06:16:00').lateMinutes, 16);
    assert.deepEqual([read('15:00:00').type, read('15:01:00').source], ['out', 'device']);
  });

  it('punches from a User ID nobody has are listed, and attach to the employee added for it later', async () => {
    await allowDevice();
    await upload(attlog([['4242', '2026-10-05 06:05:00'], ['4242', '2026-10-05 14:02:00'], ['4242', '2023-01-02 08:00:00']])).expect(200);
    const unmatched = (await admin.get('/api/attendance/unmatched').expect(200)).body.data;
    assert.deepEqual(unmatched.map((u) => [u.pin, u.count, u.devices]), [['4242', 3, [SN]]]);

    // Added later with that ID number (and an AM shift that day): the punches become theirs, read
    // against the schedule — except the one from before they were hired.
    const departments = (await admin.get('/api/departments')).body.data;
    const created = (
      await admin
        .post('/api/employees')
        .send({
          firstName: 'Nina',
          lastName: 'Reyes',
          idNo: '4242',
          departmentId: departments.find((d) => d.name === 'Accounting').id,
          position: 'Accountant',
          status: 'Active',
          statusDate: '2024-01-15',
          dateHired: '2024-01-15',
          sex: 'Female',
        })
        .expect(201)
    ).body.data;
    const list = (await admin.get(`/api/attendance?employeeId=${created.id}`).expect(200)).body.data;
    assert.deepEqual(list.map((p) => p.time).sort(), ['06:05:00', '14:02:00']);
    assert.ok(list.every((p) => p.employee.idNo === '4242'));
    assert.deepEqual((await admin.get('/api/attendance/unmatched').expect(200)).body.data.map((u) => [u.pin, u.count]), [['4242', 1]]);

    // With a shift that day, saving again reads them against it (clock-in, then clock-out).
    await Shift.create({ employeeId: created.id, date: '2026-10-05', code: 'AM' });
    await AttendanceLog.updateMany({ employeeId: created.id }, { $set: { employeeId: null } }); // as if just arrived unmatched
    const full = (await admin.get(`/api/employees/${created.id}`).expect(200)).body.data;
    await admin.put(`/api/employees/${created.id}`).send(full).expect(200);
    const read = (await admin.get(`/api/attendance?employeeId=${created.id}`).expect(200)).body.data;
    assert.deepEqual(
      read.map((p) => [p.time, p.type, p.source, p.shiftCode]).sort(),
      [['06:05:00', 'in', 'schedule', 'AM'], ['14:02:00', 'out', 'schedule', 'AM']]
    );
  });

  it('an ID number changed by mistake and put back picks up the punches made meanwhile', async () => {
    await allowDevice();
    const employee = (await admin.get('/api/employees?limit=100')).body.data.find((e) => e.idNo === '1');
    const full = (await admin.get(`/api/employees/${employee.id}`).expect(200)).body.data;
    await admin.put(`/api/employees/${full.id}`).send({ ...full, idNo: '999' }).expect(200);
    await upload(attlog([['1', '2026-10-06 09:00:00']])).expect(200);
    assert.deepEqual((await admin.get('/api/attendance/unmatched').expect(200)).body.data.map((u) => u.pin), ['1']);

    await admin.put(`/api/employees/${full.id}`).send({ ...full, idNo: '1' }).expect(200);
    const list = (await admin.get(`/api/attendance?employeeId=${full.id}`).expect(200)).body.data;
    assert.ok(list.some((p) => p.date === '2026-10-06' && p.time === '09:00:00'));
    assert.deepEqual((await admin.get('/api/attendance/unmatched').expect(200)).body.data, []);

    // Punches that already belong to someone never move.
    const before = await AttendanceLog.countDocuments({ employeeId: full.id });
    await admin.put(`/api/employees/${full.id}`).send({ ...full, idNo: '998' }).expect(200);
    assert.equal(await AttendanceLog.countDocuments({ employeeId: full.id }), before);
  });

  it('the unmatched list is for Configuration', async () => {
    const user = await ctx.signIn('user');
    await user.get('/api/attendance/unmatched').expect(403);
  });

  it('the log lists the 20 latest punches, matched or not, newest first (for Configuration)', async () => {
    await allowDevice();
    // 25 punches a minute apart: User ID 1 (an employee) and 4242 (nobody) taking turns.
    const punches = Array.from({ length: 25 }, (_, i) => [i % 2 ? '4242' : '1', `2026-10-05 07:${String(10 + i).padStart(2, '0')}:00`]);
    await upload(attlog(punches)).expect(200);

    const log = (await admin.get('/api/attendance/recent').expect(200)).body.data;
    assert.equal(log.length, 20);
    assert.deepEqual(log.slice(0, 2).map((p) => [p.time, p.pin]), [['07:34:00', '1'], ['07:33:00', '4242']]);
    assert.equal(log[0].employee.idNo, '1');
    assert.ok(log[0].employee.name);
    assert.equal(log[1].employee, null, 'an unmatched punch is listed too');
    assert.equal(log[0].deviceSerial, SN);
    assert.ok(['in', 'out'].includes(log[0].type));

    const user = await ctx.signIn('user');
    await user.get('/api/attendance/recent').expect(403);
  });

  it('a device is called by its name: the one it reports (options, or INFO once connected), or one given here', async () => {
    await ctx.request().get(`/iclock/cdata?SN=${SN}&options=all`).expect(200);
    const device = () => admin.get('/api/attendance/devices').expect(200).then((res) => res.body.data.devices[0]);
    const { id } = await device();
    assert.deepEqual([(await device()).name, (await device()).reportedName], ['', '']);
    // Not yet connected: not asked.
    await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200, 'OK');
    await admin.put(`/api/attendance/devices/${id}`).send({ allowed: true }).expect(200);
    // Connected without a name: asked once for its information.
    assert.equal((await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200)).text, 'C:1:INFO\n');
    await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200, 'OK');
    await ctx.request().post(`/iclock/devicecmd?SN=${SN}`).set('Content-Type', 'text/plain')
      .send('ID=1&Return=0&CMD=INFO\n~DeviceName=SpeedFace-V5L\nMAC=00:17:61:12:34:56\nTransactionCount=12\n').expect(200, 'OK');
    assert.equal((await device()).reportedName, 'SpeedFace-V5L');
    // Its options upload says it too (newer firmware).
    await reportName('Lobby');
    assert.equal((await device()).reportedName, 'Lobby');

    // Renamed here; blank goes back to the reported name. The log shows the name.
    const renamed = (await admin.put(`/api/attendance/devices/${id}`).send({ name: '  ER entrance ' }).expect(200)).body.data;
    assert.deepEqual([renamed.name, renamed.allowed], ['ER entrance', true], 'renaming leaves it connected');
    assert.ok((await admin.put(`/api/attendance/devices/${id}`).send({ name: 'x'.repeat(61) }).expect(422)).body.error.fields.name);
    await connectedLongAgo();
    await upload(attlog([['1', '2026-10-05 06:01:00']])).expect(200, 'OK');
    const [punch] = (await admin.get('/api/attendance/recent').expect(200)).body.data;
    assert.deepEqual([punch.deviceName, punch.deviceSerial], ['ER entrance', SN]);
    await admin.put(`/api/attendance/devices/${id}`).send({ name: '' }).expect(200);
    assert.equal((await admin.get('/api/attendance/recent').expect(200)).body.data[0].deviceName, 'Lobby');
  });

  it('Download data: the request goes out when the device checks in, and its reply is recorded', async () => {
    await allowDevice();
    const [device] = (await admin.get('/api/attendance/devices').expect(200)).body.data.devices;
    assert.ok((await admin.post(`/api/attendance/devices/${device.id}/fetch`).send({ from: '2026-10-05', to: '2026-10-01' }).expect(422)).body.error.fields.to);

    const asked = (await admin.post(`/api/attendance/devices/${device.id}/fetch`).send({ from: '2026-10-01', to: '2026-10-04' }).expect(200)).body.data;
    assert.deepEqual(asked.commands.map((c) => [c.kind, c.status]), [['fetch', 'queued'], ['check', 'queued']]);
    // Its bookmark is cleared, so firmware without the date-range query sends everything it has.
    assert.match((await ctx.request().get(`/iclock/cdata?SN=${SN}`)).text, /ATTLOGStamp=None/);

    const handed = (await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200)).text;
    assert.equal(handed, 'C:1:DATA QUERY ATTLOG StartTime=2026-10-01 00:00:00\tEndTime=2026-10-04 23:59:59\nC:2:CHECK\n');
    await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200, 'OK'); // handed over once

    await ctx.request().post(`/iclock/devicecmd?SN=${SN}`).set('Content-Type', 'text/plain').send('ID=1&Return=0&CMD=DATA\nID=2&Return=-1&CMD=CHECK\n').expect(200, 'OK');
    const after = (await admin.get('/api/attendance/devices').expect(200)).body.data.devices[0];
    assert.deepEqual(after.commands.map((c) => [c.cmdId, c.status, c.returnCode]), [[1, 'done', 0], [2, 'failed', -1]]);

    // Disconnected: no downloading.
    await admin.put(`/api/attendance/devices/${device.id}`).send({ allowed: false }).expect(200);
    assert.ok((await admin.post(`/api/attendance/devices/${device.id}/fetch`).send({ from: '2026-10-01', to: '2026-10-04' }).expect(422)).body.error.fields.device);
  });

  it('connecting is for live scans: confirmed by a check-in, the backlog skipped, earlier punches only by Download data', async () => {
    await ctx.request().get(`/iclock/cdata?SN=${SN}&options=all`).expect(200);
    await reportName();
    const [device] = (await admin.get('/api/attendance/devices').expect(200)).body.data.devices;
    const connected = (await admin.put(`/api/attendance/devices/${device.id}`).send({ allowed: true }).expect(200)).body.data;
    assert.ok(connected.connectedAt);
    assert.ok(new Date(connected.lastSeenAt) < new Date(connected.connectedAt)); // not confirmed yet
    // Can't download until it has checked in.
    assert.ok((await admin.post(`/api/attendance/devices/${device.id}/fetch`).send({ from: '2026-10-01', to: '2026-10-01' }).expect(422)).body.error.fields.device);

    await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200, 'OK');
    const confirmed = (await admin.get('/api/attendance/devices').expect(200)).body.data.devices[0];
    assert.ok(new Date(confirmed.lastSeenAt) >= new Date(confirmed.connectedAt));

    // Its backlog (two days ago) isn't taken in; a scan made now is.
    const pad = (n) => String(n).padStart(2, '0');
    const at = (d) => `${localKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    await upload(attlog([['2', at(twoDaysAgo)], ['2', at(new Date())]])).expect(200, 'OK');
    assert.equal(await AttendanceLog.countDocuments(), 1);

    // Download data for that day: once handed over, the device's upload for it is taken in and counted.
    const day = localKey(twoDaysAgo);
    await admin.post(`/api/attendance/devices/${device.id}/fetch`).send({ from: day, to: day }).expect(200);
    await ctx.request().get(`/iclock/getrequest?SN=${SN}`).expect(200);
    await upload(attlog([['2', at(twoDaysAgo)]])).expect(200, 'OK');
    await upload(attlog([['2', at(twoDaysAgo)]])).expect(200, 'OK'); // sent twice: counted, stored once
    assert.equal(await AttendanceLog.countDocuments(), 2);
    const download = (await admin.get('/api/attendance/devices').expect(200)).body.data.devices[0].commands.find((c) => c.kind === 'fetch');
    assert.deepEqual([download.received, download.added], [2, 1]);
    assert.ok(download.lastDataAt);

    // Disconnected: punches refused, and its connected time cleared.
    const off = (await admin.put(`/api/attendance/devices/${device.id}`).send({ allowed: false }).expect(200)).body.data;
    assert.equal(off.connectedAt, null);
    await upload(attlog([['2', at(new Date())]])).expect(403);
  });

  it("deleting an employee deletes their punches; fetched again from the device, they come back unmatched", async () => {
    await allowDevice();
    const employee = (await admin.get('/api/employees?limit=100')).body.data.find((e) => e.idNo === '2');
    await upload(attlog([['2', '2026-10-05 08:00:00'], ['2', '2026-10-05 17:00:00']])).expect(200);
    assert.equal(await AttendanceLog.countDocuments({ employeeId: employee.id }), 2);

    await admin.delete(`/api/employees/${employee.id}`).expect(204);
    assert.equal(await AttendanceLog.countDocuments({ pin: '2' }), 0);

    // The device sends them again (as it would after Fetch from device): stored, with nobody to match.
    await upload(attlog([['2', '2026-10-05 08:00:00'], ['2', '2026-10-05 17:00:00']])).expect(200);
    assert.deepEqual((await admin.get('/api/attendance/unmatched').expect(200)).body.data.map((u) => [u.pin, u.count]), [['2', 2]]);
  });
});
