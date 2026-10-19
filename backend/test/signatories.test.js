import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

const { Employee, Position } = await import('../src/models/index.js');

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

const approver = { approverName: 'Juan Dela Cruz, MD', approverTitle: 'Medical Director' };
const savePrint = (fields) => admin.put('/api/settings/print').send({ ...approver, ...fields });

/** An employee in a position that can sign (made so here), and one whose position can't. */
async function signerAndNot() {
  const signer = await Employee.findOne({ position: { $nin: ['', null] } }).lean();
  await Position.updateMany({}, { $set: { canSign: false } });
  await Position.updateOne({ name: signer.position }, { $set: { canSign: true } });
  const other = await Employee.findOne({ position: { $nin: [signer.position, '', null] } }).lean();
  return { signer: String(signer._id), other: String(other._id) };
}

const fakeIds = (n) => Array.from({ length: n }, (_, i) => `aaaaaaaaaaaaaaaaaaaaaa${String(i).padStart(2, '0')}`);

describe('signatories: up to five lines', () => {
  it('saves editable labels and standing signatories, who must be able to sign', async () => {
    const { signer, other } = await signerAndNot();

    const saved = (
      await savePrint({
        signatoryLabels: ['Prepared by:', 'Checked by:', 'Verified by:', 'Noted by:'],
        standingSignatories: [{ enabled: true, employeeId: signer, label: 'Noted by:' }, { enabled: false, employeeId: '', label: 'Recommending approval:' }],
      }).expect(200)
    ).body.data;
    assert.deepEqual(saved.signatoryLabels, ['Prepared by:', 'Checked by:', 'Verified by:', 'Noted by:']);
    assert.deepEqual(saved.standingSignatories[0], { enabled: true, employeeId: signer, label: 'Noted by:', custom: false, name: '', title: '' });

    // Or someone typed in: a name is needed while it's on; no employee is kept with it.
    const typed = (
      await savePrint({ standingSignatories: [{ enabled: true, custom: true, employeeId: signer, name: 'Ana Cruz, RN', title: 'Chief Nurse', label: 'Noted by:' }] }).expect(200)
    ).body.data.standingSignatories[0];
    assert.deepEqual(typed, { enabled: true, employeeId: '', label: 'Noted by:', custom: true, name: 'Ana Cruz, RN', title: 'Chief Nurse' });
    const unnamed = await savePrint({ standingSignatories: [{ enabled: true, custom: true, name: ' ', label: 'Noted by:' }] }).expect(422);
    assert.ok(unnamed.body.error.fields['standingSignatories.0.name']);

    // How names print.
    const cased = (await savePrint({ signatoryNameCase: 'upper', employeeNameCase: 'title' }).expect(200)).body.data;
    assert.equal(cased.signatoryNameCase, 'upper');
    assert.equal(cased.employeeNameCase, 'title');
    assert.ok((await savePrint({ employeeNameCase: 'shout' }).expect(422)).body.error.fields.employeeNameCase);
    assert.equal((await savePrint({ employeeNameFormat: 'last' }).expect(200)).body.data.employeeNameFormat, 'last');
    assert.equal((await savePrint({}).expect(200)).body.data.showHolidays, true); // on unless switched off
    assert.equal((await savePrint({ showHolidays: false }).expect(200)).body.data.showHolidays, false);
    assert.equal((await savePrint({}).expect(200)).body.data.showConfidentialNote, true);
    assert.equal((await savePrint({ showConfidentialNote: false }).expect(200)).body.data.showConfidentialNote, false);
    assert.ok((await savePrint({ signatoryNameFormat: 'middle' }).expect(422)).body.error.fields.signatoryNameFormat);

    const notSigning = await savePrint({ standingSignatories: [{ enabled: true, employeeId: other, label: 'Noted by:' }] }).expect(422);
    assert.ok(notSigning.body.error.fields['standingSignatories.0.employeeId']);
    const nobody = await savePrint({ standingSignatories: [{ enabled: true, employeeId: '', label: 'Noted by:' }] }).expect(422);
    assert.ok(nobody.body.error.fields['standingSignatories.0.employeeId']);
    const long = await savePrint({ signatoryLabels: ['x'.repeat(41)] }).expect(422);
    assert.ok(long.body.error.fields['signatoryLabels.0']);
  });

  it('each schedule picks the lines left: 4, fewer with standing signatories, never one of them', async () => {
    const { signer } = await signerAndNot();
    const [department] = (await admin.get('/api/departments')).body.data;
    const schedule = (signatoryIds) => ({ departmentId: department.id, year: 2030, month: 0, period: 1, name: 'Signers', employeeIds: [], signatoryIds });

    const five = await admin.post('/api/schedules').send(schedule(fakeIds(5))).expect(422);
    assert.match(five.body.error.fields.signatoryIds, /at most 4/);

    await savePrint({ standingSignatories: [{ enabled: true, employeeId: signer, label: 'Noted by:' }] }).expect(200);
    const four = await admin.post('/api/schedules').send(schedule(fakeIds(4))).expect(422);
    assert.match(four.body.error.fields.signatoryIds, /at most 3/);
    const standing = await admin.post('/api/schedules').send(schedule([signer])).expect(422);
    assert.match(standing.body.error.fields.signatoryIds, /already signs every schedule/);
  });

  it('keeps the signature lines a schedule was made with, until its signatories are picked again', async () => {
    const { signer } = await signerAndNot();
    const person = await Employee.findById(signer).lean();
    await savePrint({}).expect(200);
    const created = (
      await admin
        .post('/api/schedules')
        .send({ departmentId: String(person.departmentId), year: 2030, month: 0, period: 1, name: 'Kept', employeeIds: [signer], signatoryIds: [signer] })
        .expect(201)
    ).body.data;
    const lines = created.signatories;
    assert.equal(lines.length, 2);
    assert.equal(lines[0].label, 'Prepared by:');
    assert.equal(lines[0].title, person.position);
    assert.deepEqual(lines[1], { label: 'Approved by:', name: 'Juan Dela Cruz, MD', title: 'Medical Director' });

    // Later: the signer's name, the approver and how names print all change...
    await Employee.updateOne({ _id: signer }, { $set: { firstName: 'Renamed', name: 'Renamed Person' } });
    await admin.put('/api/settings/print').send({ approverName: 'Someone Else', approverTitle: 'Director', signatoryNameCase: 'upper' }).expect(200);
    // ...and saving the schedule's notes keeps its lines.
    const details = { signatoryIds: [signer], notes: 'Holiday pay applies.' };
    assert.deepEqual((await admin.put(`/api/schedules/${created.id}`).send(details).expect(200)).body.data.signatories, lines);
    assert.deepEqual((await admin.get(`/api/schedules/${created.id}`).expect(200)).body.data.signatories, lines);

    // Picking the signatories again (their dialog) takes today's names and settings.
    const refreshed = (await admin.put(`/api/schedules/${created.id}`).send({ ...details, refreshSignatories: true }).expect(200)).body.data.signatories;
    assert.match(refreshed[0].name, /^RENAMED /);
    assert.deepEqual(refreshed[1], { label: 'Approved by:', name: 'SOMEONE ELSE', title: 'Director' });
  });
});

describe('signatories: a blank name with a position', () => {
  it('keeps its place, prints an empty name over the position, and can be filled in later', async () => {
    const { signer } = await signerAndNot();
    const signerRecord = await Employee.findById(signer).lean();
    const position = signerRecord.position;
    const members = (await admin.get(`/api/employees?department=${signerRecord.departmentId}&limit=50`)).body.data.filter((e) => e.status === 'Active');
    const roster = members.slice(0, 2).map((e) => e.id);
    const base = { departmentId: String(signerRecord.departmentId), year: 2026, month: 0, period: 1, name: 'Blank signer', employeeIds: roster };

    const created = (await admin.post('/api/schedules').send({ ...base, signatoryIds: [`position:${position}`] }).expect(201)).body.data;
    assert.deepEqual(created.signatoryIds, [`position:${position}`]);
    assert.equal(created.signatories[0].name, '');
    assert.equal(created.signatories[0].title, position);
    assert.ok(created.signatories[0].label);

    // Only a position that can sign; and only well-formed entries.
    const notSigning = (await Position.findOne({ canSign: false }).lean()).name;
    const refused = await admin.post('/api/schedules').send({ ...base, period: 2, signatoryIds: [`position:${notSigning}`] }).expect(422);
    assert.match(refused.body.error.fields.signatoryIds, /position that can sign/);
    await admin.post('/api/schedules').send({ ...base, period: 2, signatoryIds: ['someone'] }).expect(422);

    // Filled in later: the person in its place.
    const filled = (await admin.put(`/api/schedules/${created.id}`).send({ signatoryIds: [signer], notes: '' }).expect(200)).body.data;
    assert.deepEqual(filled.signatoryIds, [signer]);
    assert.notEqual(filled.signatories[0].name, '');

    // A preset keeps one too.
    const preset = (await admin.post('/api/presets').send({ name: 'With blank', departmentId: base.departmentId, employeeIds: roster, signatoryIds: [signer, `position:${position}`] }).expect(201)).body.data;
    assert.deepEqual(preset.signatoryIds, [signer, `position:${position}`]);
  });
});
