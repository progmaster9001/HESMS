import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

// Its own file (so its own app): sign-ins here shouldn't share a rate-limit budget with
// accounts.test.js's deliberate failed attempts.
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

describe('deactivated users', () => {
  it("can't sign in, are told why, and lose any open session at once", async () => {
    const hr = (await admin.get('/api/users')).body.data.find((u) => u.username === 'hr');
    assert.equal(hr.active, true);
    const open = await ctx.signIn('hr');
    await open.get('/api/auth/me').expect(200);

    await admin.put(`/api/users/${hr.id}`).send({ ...hr, password: '', active: false }).expect(200);

    // The open session ends on its next request.
    const ended = await open.get('/api/auth/me').expect(401);
    assert.match(ended.body.error.message, /deactivated/);
    await open.get('/api/employees').expect(401);

    // Signing in: the right password gets the deactivated message; a wrong one stays generic.
    const refused = await ctx.request().post('/api/auth/login').send({ username: 'hr', password: 'hr12345' }).expect(403);
    assert.equal(refused.body.error.message, 'User deactivated. Please contact the system administrator.');
    const wrong = await ctx.request().post('/api/auth/login').send({ username: 'hr', password: 'nope-1234' }).expect(401);
    assert.doesNotMatch(wrong.body.error.message, /deactivated/);

    // Reactivated: signs in again.
    await admin.put(`/api/users/${hr.id}`).send({ ...hr, password: '', active: true }).expect(200);
    await ctx.signIn('hr');
  });

  it("you can't deactivate yourself or the only active Admin", async () => {
    const me = (await admin.get('/api/users')).body.data.find((u) => u.username === 'admin');
    const self = await admin.put(`/api/users/${me.id}`).send({ ...me, password: '', active: false }).expect(422);
    assert.match(self.body.error.fields.active, /signed in with/);

    // Another Admin can't switch off the only active one either.
    const other = (await admin.post('/api/users').send({ name: 'Second', username: 'second', password: 'Tidal-Lantern-42', role: 'Admin' }).expect(201)).body.data;
    await admin.put(`/api/users/${other.id}`).send({ ...other, password: '', active: false }).expect(200); // two Admins: fine
    const second = await ctx.signIn('admin');
    const last = await second.put(`/api/users/${me.id}`).send({ ...me, password: '', role: 'User' }).expect(422);
    assert.ok(last.body.error.fields.role); // the only *active* Admin can't be demoted
  });
});
