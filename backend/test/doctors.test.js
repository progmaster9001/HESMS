import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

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

const doctor = (overrides = {}) => ({ lastName: 'Santos', firstName: 'Maria', title: 'MD', specialty: 'Pediatrics', affiliation: 'active', ...overrides });

describe('doctors directory', () => {
  it('starts empty, numbers doctors and credentials, and never reuses a number', async () => {
    const empty = (await admin.get('/api/doctors').expect(200)).body.data;
    assert.deepEqual(empty, { doctors: [], credentials: [], warningDays: 90 });

    const first = (await admin.post('/api/doctors').send(doctor()).expect(201)).body.data;
    const second = (await admin.post('/api/doctors').send(doctor({ lastName: 'Cruz' })).expect(201)).body.data;
    assert.equal(first.id, 'DR-0001');
    assert.equal(second.id, 'DR-0002');
    assert.equal(first.email, null); // unknown details are null

    await admin.delete(`/api/doctors/${second.id}`).expect(204);
    const third = (await admin.post('/api/doctors').send(doctor({ lastName: 'Reyes' })).expect(201)).body.data;
    assert.equal(third.id, 'DR-0003');

    const credential = (await admin.post(`/api/doctors/${first.id}/credentials`)
      .send({ type: 'prc', number: '0123456', expirationDate: '2030-01-31', verification: 'verified' }).expect(201)).body.data;
    assert.equal(credential.id, 'CR-0001');
    assert.equal(credential.doctorId, 'DR-0001');

    const directory = (await admin.get('/api/doctors')).body.data;
    assert.deepEqual(directory.doctors.map((d) => d.id), ['DR-0001', 'DR-0003']);
    assert.equal(directory.credentials.length, 1);
  });

  it('checks doctors and credentials with the forms\' rules', async () => {
    const bad = await admin.post('/api/doctors').send({ lastName: ' ', email: 'not-an-email', affiliation: 'retired' }).expect(422);
    for (const field of ['lastName', 'firstName', 'specialty', 'affiliation', 'email']) assert.ok(bad.body.error.fields[field], field);

    const { id } = (await admin.post('/api/doctors').send(doctor()).expect(201)).body.data;
    const credential = await admin.post(`/api/doctors/${id}/credentials`)
      .send({ type: 'qualification', issueDate: '2025-01-01', expirationDate: '2024-01-01' }).expect(422);
    for (const field of ['category', 'designation', 'expirationDate']) assert.ok(credential.body.error.fields[field], field);
    await admin.post('/api/doctors/DR-9999/credentials').send({ type: 'bls' }).expect(404);
  });

  it('edits a doctor and a credential (whose type stays), and deleting a doctor takes their credentials', async () => {
    const { id } = (await admin.post('/api/doctors').send(doctor()).expect(201)).body.data;
    const edited = (await admin.put(`/api/doctors/${id}`).send(doctor({ specialty: 'Surgery', phone: '0917 000 0000' })).expect(200)).body.data;
    assert.equal(edited.specialty, 'Surgery');
    assert.equal(edited.phone, '0917 000 0000');

    const cred = (await admin.post(`/api/doctors/${id}/credentials`).send({ type: 'bls', expirationDate: '2027-05-01' }).expect(201)).body.data;
    const changed = (await admin.put(`/api/doctor-credentials/${cred.id}`).send({ type: 'acls', expirationDate: '2028-05-01', verification: 'verified' }).expect(200)).body.data;
    assert.equal(changed.type, 'bls');
    assert.equal(changed.expirationDate, '2028-05-01');

    await admin.delete(`/api/doctors/${id}`).expect(204);
    assert.deepEqual((await admin.get('/api/doctors')).body.data.credentials, []);
    await admin.put(`/api/doctors/${id}`).send(doctor()).expect(404);
  });

  it('keeps the warning days (1-365) for everyone', async () => {
    await admin.put('/api/doctors/settings').send({ warningDays: 0 }).expect(422);
    await admin.put('/api/doctors/settings').send({ warningDays: 60 }).expect(200);
    assert.equal((await admin.get('/api/doctors')).body.data.warningDays, 60);
  });

  it('follows the access matrix: view to read, add / edit / delete to change', async () => {
    const user = await ctx.signIn('user');
    await user.get('/api/doctors').expect(403);
    await user.post('/api/doctors').send(doctor()).expect(403);

    const matrix = (await admin.get('/api/access-matrix')).body.data;
    matrix.User = { ...matrix.User, doctors: { view: true, add: false, edit: false, delete: false } };
    await admin.put('/api/access-matrix').send({ matrix }).expect(200);
    const { id } = (await admin.post('/api/doctors').send(doctor()).expect(201)).body.data;
    await user.get('/api/doctors').expect(200);
    await user.post('/api/doctors').send(doctor()).expect(403);
    await user.put(`/api/doctors/${id}`).send(doctor()).expect(403);
    await user.post(`/api/doctors/${id}/credentials`).send({ type: 'bls' }).expect(403);
    await user.put('/api/doctors/settings').send({ warningDays: 30 }).expect(403);
    await user.delete(`/api/doctors/${id}`).expect(403);
  });

  it('moves doctors saved in a browser, giving them new IDs and keeping their credentials with them', async () => {
    await admin.post('/api/doctors').send(doctor()).expect(201); // DR-0001 is taken on the server
    const local = {
      doctors: [
        { id: 'DR-0001', ...doctor({ lastName: 'FromBrowser' }) },
        { id: 'DR-0002', lastName: '', firstName: 'Incomplete' }, // skipped: not a valid doctor
      ],
      credentials: [
        { id: 'CR-0001', doctorId: 'DR-0001', type: 'prc', number: '999' },
        { id: 'CR-0002', doctorId: 'DR-0002', type: 'bls' }, // its doctor was skipped
      ],
    };
    const result = (await admin.post('/api/doctors/import').send(local).expect(200)).body.data;
    assert.deepEqual(result, { doctors: 1, credentials: 1, skipped: 2 });
    const directory = (await admin.get('/api/doctors')).body.data;
    const moved = directory.doctors.find((d) => d.lastName === 'FromBrowser');
    assert.equal(moved.id, 'DR-0002');
    assert.equal(directory.credentials[0].doctorId, moved.id);
  });
});
