import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

const { AttendanceLog, Employee } = await import('../src/models/index.js');

/*
 * fixtures/att2000.mdb: a small ZKTime-style database — USERINFO (USERID 1 → User ID "2", 2 → "35",
 * 3 → "99999") and six CHECKINOUT rows, five of them 1–3 Sep 2026 and one on 15 Aug.
 */
const database = readFileSync(new URL('./fixtures/att2000.mdb', import.meta.url));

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

const importRange = (from, to, file = database) =>
  admin.post('/api/attendance/import').field('from', from).field('to', to).attach('file', file, 'att2000.mdb');

describe('import from the attendance software database', () => {
  it('takes in the punches of the date range, matched through USERINFO, and skips ones already here', async () => {
    const { body } = await importRange('2026-09-01', '2026-09-30').expect(200);
    assert.deepEqual(
      { found: body.data.found, added: body.data.added, alreadyHad: body.data.alreadyHad, unmatched: body.data.unmatched },
      { found: 5, added: 5, alreadyHad: 0, unmatched: 3 } // User IDs 35 and 99999: no such employee in the test data
    );

    const two = await Employee.findOne({ idNo: 'E-002' });
    const theirs = await AttendanceLog.find({ employeeId: two._id }).sort({ punchedAt: 1 }).lean();
    assert.deepEqual(
      theirs.map((p) => [p.pin, p.date, p.time, p.verifyMode, p.deviceSerial, p.live]),
      [
        ['2', '2026-09-01', '07:52:10', 1, 'OLD-DEVICE', false],
        ['2', '2026-09-01', '16:05:44', 15, 'OLD-DEVICE', false], // a face scan
      ]
    );
    assert.equal(await AttendanceLog.countDocuments({ pin: { $in: ['35', '99999'] }, employeeId: null }), 3);

    // Again, wider: only the August punch is new.
    const again = (await importRange('2026-08-01', '2026-09-30').expect(200)).body.data;
    assert.equal(again.found, 6);
    assert.equal(again.added, 1);
    assert.equal(again.alreadyHad, 5);
  });

  it('a punch the device already sent is not stored twice', async () => {
    const two = await Employee.findOne({ idNo: 'E-002' });
    await AttendanceLog.create({
      deviceSerial: 'LIVE-DEVICE', pin: '2', date: '2026-09-01', time: '07:52:10', punchedAt: new Date('2026-09-01T07:52:10'),
      employeeId: two._id, type: 'in', source: 'device',
    });
    const { data } = (await importRange('2026-09-01', '2026-09-01').expect(200)).body;
    assert.equal(data.found, 2);
    assert.equal(data.added, 1);
  });

  it('refuses a file that is not an Access database, and a backwards range', async () => {
    const notADatabase = await importRange('2026-09-01', '2026-09-30', Buffer.from('hello')).expect(400);
    assert.ok(notADatabase.body.error.fields.file);
    const backwards = await importRange('2026-09-30', '2026-09-01').expect(422);
    assert.ok(backwards.body.error.fields.to);
  });
});
