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

const holiday = (overrides = {}) => ({ name: 'Hospital Foundation Day', date: '2026-03-15', type: 'specialNonWorking', ...overrides });

describe('holidays', () => {
  it('the sample data includes this year’s usual Philippine holidays', async () => {
    const year = new Date().getFullYear();
    const list = (await admin.get(`/api/holidays?year=${year}`).expect(200)).body.data;
    assert.ok(list.some((h) => h.name === "New Year's Day" && h.date === `${year}-01-01` && h.type === 'regular'));
    assert.ok(list.every((h) => h.date.startsWith(String(year))));
  });

  it('creates, lists in date order, updates and deletes', async () => {
    const created = (await admin.post('/api/holidays').send(holiday()).expect(201)).body.data;
    assert.equal(created.type, 'specialNonWorking');

    const list = (await admin.get('/api/holidays?year=2026').expect(200)).body.data;
    assert.deepEqual(list.map((h) => h.date), [...list.map((h) => h.date)].sort());
    assert.ok(list.some((h) => h.id === created.id));

    const updated = await admin.put(`/api/holidays/${created.id}`).send(holiday({ type: 'specialWorking' })).expect(200);
    assert.equal(updated.body.data.type, 'specialWorking');

    await admin.delete(`/api/holidays/${created.id}`).expect(204);
    await admin.delete(`/api/holidays/${created.id}`).expect(404);
  });

  it('validates name, date and type, and one name per date', async () => {
    const bad = await admin.post('/api/holidays').send({ name: '', date: '2026-02-30', type: 'bank' }).expect(422);
    for (const field of ['name', 'date', 'type']) assert.ok(bad.body.error.fields[field], field);
    assert.ok((await admin.post('/api/holidays').send({ name: 'X', date: '2026-05-05' }).expect(422)).body.error.fields.type);

    await admin.post('/api/holidays').send(holiday()).expect(201);
    const dup = await admin.post('/api/holidays').send(holiday({ name: 'hospital foundation day' })).expect(422);
    assert.ok(dup.body.error.fields.name);
    await admin.post('/api/holidays').send(holiday({ date: '2027-03-15' })).expect(201); // another date is fine

    await admin.get('/api/holidays?year=nope').expect(400);
  });

  it('everyone signed in can read them; changing them needs the Holidays privileges', async () => {
    const user = await ctx.signIn('user');
    await user.get('/api/holidays').expect(200);
    await user.post('/api/holidays').send(holiday()).expect(403);

    await admin.put('/api/access-matrix').send({ matrix: { User: { holidays: { add: true } } } }).expect(200);
    await user.post('/api/holidays').send(holiday()).expect(201);
  });
});
