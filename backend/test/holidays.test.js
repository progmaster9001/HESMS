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
    assert.ok(list.some((h) => h.name === "New Year's Day" && h.date === `${year}-01-01` && h.type === 'regular' && h.repeatsYearly));
    // Fixed-date ones are stored once and repeat; movable ones (Holy Week) are per year.
    assert.ok(list.every((h) => h.repeatsYearly || h.date.startsWith(String(year))));
    assert.equal(list.filter((h) => h.name === 'Christmas Day').length, 1);
    const goodFriday = list.find((h) => h.name === 'Good Friday');
    assert.equal(goodFriday.repeatsYearly, false);
  });

  it('a yearly holiday is listed for every year; a one-year one only for its own', async () => {
    const yearly = (await admin.post('/api/holidays').send(holiday()).expect(201)).body.data;
    assert.equal(yearly.repeatsYearly, true); // the default
    assert.equal(yearly.active, true);
    const once = (await admin.post('/api/holidays').send(holiday({ name: 'Hospital Jubilee', date: '2026-07-01', repeatsYearly: false })).expect(201)).body.data;

    const in2030 = (await admin.get('/api/holidays?year=2030').expect(200)).body.data;
    assert.ok(in2030.some((h) => h.id === yearly.id));
    assert.ok(!in2030.some((h) => h.id === once.id));
    assert.ok((await admin.get('/api/holidays?year=2026').expect(200)).body.data.some((h) => h.id === once.id));
  });

  it('can be switched off and on without being deleted', async () => {
    const created = (await admin.post('/api/holidays').send(holiday()).expect(201)).body.data;
    const off = (await admin.put(`/api/holidays/${created.id}`).send({ ...holiday(), active: false }).expect(200)).body.data;
    assert.equal(off.active, false);
    // Still listed (the Holidays page shows it greyed out); left out of a save, it stays off.
    assert.ok((await admin.get('/api/holidays').expect(200)).body.data.some((h) => h.id === created.id && !h.active));
    assert.equal((await admin.put(`/api/holidays/${created.id}`).send(holiday({ type: 'regular' })).expect(200)).body.data.active, false);
    assert.equal((await admin.put(`/api/holidays/${created.id}`).send({ ...holiday(), active: true }).expect(200)).body.data.active, true);
    assert.ok((await admin.put(`/api/holidays/${created.id}`).send({ ...holiday(), active: 'yes' }).expect(422)).body.error.fields.active);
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

  it('validates name, date and type, and one name per date (per month and day when yearly)', async () => {
    const bad = await admin.post('/api/holidays').send({ name: '', date: '2026-02-30', type: 'bank' }).expect(422);
    for (const field of ['name', 'date', 'type']) assert.ok(bad.body.error.fields[field], field);
    assert.ok((await admin.post('/api/holidays').send({ name: 'X', date: '2026-05-05' }).expect(422)).body.error.fields.type);

    await admin.post('/api/holidays').send(holiday()).expect(201);
    const dup = await admin.post('/api/holidays').send(holiday({ name: 'hospital foundation day' })).expect(422);
    assert.ok(dup.body.error.fields.name);
    // Yearly: the same month and day in another year is the same holiday.
    assert.ok((await admin.post('/api/holidays').send(holiday({ date: '2027-03-15' })).expect(422)).body.error.fields.name);
    await admin.post('/api/holidays').send(holiday({ date: '2026-03-16' })).expect(201); // another day is fine
    // A one-year entry on that day of another year is fine too (e.g. a movable holiday's own date).
    await admin.post('/api/holidays').send(holiday({ name: 'Foundation Week', date: '2027-03-15', repeatsYearly: false })).expect(201);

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
