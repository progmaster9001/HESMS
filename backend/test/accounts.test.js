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

describe('authentication', () => {
  it('signs in (username case-insensitive), reports the session, and signs out', async () => {
    const agent = await ctx.signIn('ADMIN', 'admin123');
    const me = await agent.get('/api/auth/me').expect(200);
    assert.equal(me.body.data.username, 'admin');
    assert.ok(!('passwordHash' in me.body.data) && !('password' in me.body.data));
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
    await agent.get('/api/employees').expect(401);
  });

  it('gives one generic message for a wrong username or password', async () => {
    const wrongPassword = await ctx.request().post('/api/auth/login').send({ username: 'admin', password: 'x' }).expect(401);
    const wrongUser = await ctx.request().post('/api/auth/login').send({ username: 'ghost', password: 'x' }).expect(401);
    assert.equal(wrongPassword.body.error.message, wrongUser.body.error.message);
    await ctx.request().post('/api/auth/login').send({ username: { $gt: '' }, password: { $gt: '' } }).expect(401);
  });
});

describe('sign-in rate limiting', () => {
  it('blocks an account+address after 5 failed attempts, without affecting others', async () => {
    const attempt = (username, password) => ctx.request().post('/api/auth/login').send({ username, password });
    for (let i = 0; i < 5; i++) await attempt('hr', 'wrong-guess').expect(401);
    const blocked = await attempt('hr', 'hr12345').expect(429); // even the right password, until the window passes
    assert.equal(blocked.body.error.code, 'TOO_MANY_REQUESTS');
    assert.ok(blocked.headers['retry-after']);
    await attempt('user', 'user1234').expect(200); // another account is unaffected
  });

  it('does not count successful sign-ins', async () => {
    for (let i = 0; i < 8; i++) await ctx.signIn('user');
  });
});

describe('password policy', () => {
  it('requires 8+ characters with a letter and a number, not containing the username, not common', async () => {
    const create = (password) => admin.post('/api/users').send({ name: 'P', username: 'pat', password, role: 'User' });
    const problem = async (password) => (await create(password).expect(422)).body.error.fields.password;
    assert.match(await problem('Ab1'), /at least 8/);
    assert.match(await problem('abcdefgh'), /letter and one number/);
    assert.match(await problem('12345678'), /letter and one number/);
    assert.match(await problem('pat-12345'), /username/);
    assert.match(await problem('Password123'), /too common/);
    await create('Tidal-Lantern-42').expect(201);
  });

  it('skips the rules when asked (any password, still not blank) — never for an Admin', async () => {
    const create = (fields) => admin.post('/api/users').send({ name: 'Q', username: 'quinn', role: 'User', skipPasswordRules: true, ...fields });
    assert.match((await create({ password: '' }).expect(422)).body.error.fields.password, /Enter a password/);
    assert.match((await create({ password: '1234', role: 'Admin' }).expect(422)).body.error.fields.password, /Admin/);
    await create({ password: '1234' }).expect(201);
    await ctx.signIn('quinn', '1234');
  });
});

describe('access matrix enforcement', () => {
  it('blocks writes the role is not allowed, and allows them once ticked', async () => {
    const user = await ctx.signIn('user');
    await user.get('/api/departments').expect(200); // reads are open to signed-in users
    const denied = await user.post('/api/departments').send({ name: 'Lab 2' }).expect(403);
    assert.equal(denied.body.error.code, 'FORBIDDEN');
    await user.get('/api/users').expect(403);

    await admin.put('/api/access-matrix').send({ matrix: { User: { departments: { add: true } } } }).expect(200);
    const matrix = (await admin.get('/api/access-matrix')).body.data;
    assert.deepEqual(matrix.User.departments, { view: true, add: true, edit: false, delete: false }); // add implies view
    await user.post('/api/departments').send({ name: 'Lab 2' }).expect(201);
  });
});

describe('users', () => {
  it('creates and updates without ever returning passwords; blank password keeps the old one', async () => {
    const created = await admin.post('/api/users').send({ name: 'Nurse Joy', username: 'joy', password: 'Secret-123', role: 'User' }).expect(201);
    assert.ok(!('passwordHash' in created.body.data));
    await admin.put(`/api/users/${created.body.data.id}`).send({ ...created.body.data, name: 'Joy', password: '' }).expect(200);
    await ctx.signIn('joy', 'Secret-123');
    assert.ok((await admin.get('/api/users')).body.data.every((u) => !('passwordHash' in u)));
  });

  it('validates usernames, passwords, roles and uniqueness', async () => {
    const res = await admin.post('/api/users').send({ name: '', username: 'bad name', password: '123', role: 'Ghost' }).expect(422);
    for (const field of ['name', 'username', 'password']) assert.ok(res.body.error.fields[field], field);
    const dup = await admin.post('/api/users').send({ name: 'X', username: 'ADMIN', password: 'Secret-123', role: 'User' }).expect(422);
    assert.equal(dup.body.error.fields.username, 'That username is already taken.');
  });

  it('protects the last Admin and the signed-in account', async () => {
    const users = (await admin.get('/api/users')).body.data;
    const me = users.find((u) => u.username === 'admin');
    await admin.delete(`/api/users/${me.id}`).expect(409);
    const demote = await admin.put(`/api/users/${me.id}`).send({ ...me, password: '', role: 'User' }).expect(422);
    assert.ok(demote.body.error.fields.role);
  });

  it("keeps Admin accounts, and a manager's own role and limits, in Admins' hands", async () => {
    // The User role may now manage users — everything short of Admin. (Signs in as "user": the
    // rate-limit tests above leave "hr" blocked for a while.)
    const matrix = (await admin.get('/api/access-matrix')).body.data;
    matrix.User = { ...matrix.User, users: { view: true, add: true, edit: true, delete: true } };
    await admin.put('/api/access-matrix').send({ matrix }).expect(200);
    const manager = await ctx.signIn('user');
    const users = (await manager.get('/api/users')).body.data;
    const self = users.find((u) => u.username === 'user');
    const theAdmin = users.find((u) => u.username === 'admin');
    const regular = users.find((u) => u.username === 'hr');

    await manager.post('/api/users').send({ name: 'X', username: 'sneaky', password: 'Long-enough-987', role: 'Admin' }).expect(403);
    await manager.put(`/api/users/${self.id}`).send({ ...self, password: '', role: 'Admin' }).expect(403);
    await manager.put(`/api/users/${theAdmin.id}`).send({ ...theAdmin, password: 'Taken-over-123' }).expect(403);
    await manager.delete(`/api/users/${theAdmin.id}`).expect(403);
    await manager.put(`/api/users/${self.id}`).send({ ...self, password: '', canFixAttendance: !self.canFixAttendance }).expect(403);
    await ctx.signIn('admin', 'admin123'); // untouched

    // Everyone else is still theirs to manage, and their own name and password too.
    await manager.put(`/api/users/${regular.id}`).send({ ...regular, password: '', name: 'Renamed' }).expect(200);
    await manager.post('/api/users').send({ name: 'Y', username: 'clerk', password: 'Long-enough-987', role: 'User' }).expect(201);
    await manager.put(`/api/users/${self.id}`).send({ ...self, password: '', name: 'Manager' }).expect(200);
  });

  it('signs an account out everywhere else when its password is changed', async () => {
    const mongoose = (await import('mongoose')).default;
    const sessions = mongoose.connection.collection('sessions');
    const regular = (await admin.get('/api/users')).body.data.find((u) => u.username === 'user');
    await sessions.insertMany([
      { _id: 'old-1', session: JSON.stringify({ cookie: {}, userId: regular.id }) },
      { _id: 'other', session: JSON.stringify({ cookie: {}, userId: 'someone-else' }) },
    ]);
    await admin.put(`/api/users/${regular.id}`).send({ ...regular, name: 'Same', password: '' }).expect(200);
    assert.equal(await sessions.countDocuments(), 2); // no new password: nobody signed out
    await admin.put(`/api/users/${regular.id}`).send({ ...regular, password: 'Brand-new-123' }).expect(200);
    assert.deepEqual((await sessions.find().toArray()).map((s) => s._id), ['other']);
    await sessions.deleteMany({});
  });
});

describe('production setup (npm run create-admin)', () => {
  it('creates missing essential statuses only once, and resets a password', async () => {
    const { Status } = await import('../src/models/index.js');
    const { ensureEssentialRecords, resetPassword } = await import('../src/services/userService.js');
    await Status.deleteMany({ name: 'Resigned' });
    assert.deepEqual(await ensureEssentialRecords(), ['status "Resigned"']);
    assert.deepEqual(await ensureEssentialRecords(), []);

    await resetPassword('ADMIN', 'Brand-new-1');
    await ctx.signIn('admin', 'Brand-new-1');
    await ctx.request().post('/api/auth/login').send({ username: 'admin', password: 'admin123' }).expect(401);
    await assert.rejects(resetPassword('ghost', 'Brand-new-1'), { code: 'NOT_FOUND' });
  });

  it('refuses to load the sample data in production', async () => {
    const { seedDatabase } = await import('../src/seed/seed.js');
    process.env.NODE_ENV = 'production';
    try {
      await assert.rejects(seedDatabase({ reset: true }), /development only/);
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });
});

describe('roles', () => {
  it('renames a role on its users and refuses to delete one in use or Admin', async () => {
    await admin.put('/api/roles/User').send({ name: 'Staff' }).expect(200);
    assert.ok((await admin.get('/api/users')).body.data.some((u) => u.role === 'Staff'));
    assert.deepEqual((await admin.get('/api/roles')).body.data, ['Admin', 'Human Resource', 'Staff']);
    await admin.delete('/api/roles/Staff').expect(409);
    await admin.delete('/api/roles/Admin').expect(409);
    assert.ok((await admin.post('/api/roles').send({ name: 'staff' }).expect(422)).body.error.fields.name);
  });
});

describe('settings', () => {
  it('stores organisation-wide settings for every client, with validation', async () => {
    await admin.put('/api/settings/branding').send({ appName: 'Hofilena Hospital', logoImage: '' }).expect(200);
    const anonymous = await ctx.request().get('/api/settings/branding').expect(200); // public: login page
    assert.equal(anonymous.body.data.appName, 'Hofilena Hospital');
    assert.ok((await admin.put('/api/settings/branding').send({ logoImage: 'javascript:alert(1)' }).expect(422)).body.error.fields.logoImage);

    const approver = { approverName: 'Juan Dela Cruz, MD', approverTitle: 'Medical Director' };
    const print = await admin.put('/api/settings/print').send({ paper: 'folio', headerAlign: 'left', headerImageHeight: 30, showTitle: false, showLegend: false, showSignatoryLabels: false, headerImage: '', ...approver }).expect(200);
    assert.equal(print.body.data.paper, 'folio');
    assert.equal(print.body.data.showLegend, false);
    assert.equal(print.body.data.showSignatoryLabels, false);
    assert.equal(print.body.data.approverName, 'Juan Dela Cruz, MD');
    // The third signature is mandatory: name and position are both required.
    const missing = (await admin.put('/api/settings/print').send({ approverName: ' ', approverTitle: '' }).expect(422)).body.error.fields;
    assert.ok(missing.approverName && missing.approverTitle);
    assert.ok((await admin.put('/api/settings/print').send({ paper: 'A0' }).expect(422)).body.error.fields.paper);

    const policy = await admin.put('/api/settings/policy').send({ baseLeaveCredits: 3, workingDayThresholdPerPeriod: 12, licenseExpiryWarningDays: 90 }).expect(200);
    assert.equal(policy.body.data.licenseExpiryWarningDays, 90);
    // Attendance rules: defaults when not sent, whole minutes when they are.
    assert.equal(policy.body.data.lateGraceMinutes, 15);
    assert.equal(policy.body.data.clockInWindowMinutes, 60);
    const attendance = { baseLeaveCredits: 3, workingDayThresholdPerPeriod: 12, lateGraceMinutes: 10, undertimeGraceMinutes: 5, clockInWindowMinutes: 90, clockOutWindowMinutes: 120 };
    const saved = (await admin.put('/api/settings/policy').send(attendance).expect(200)).body.data;
    assert.deepEqual([saved.lateGraceMinutes, saved.undertimeGraceMinutes, saved.clockInWindowMinutes, saved.clockOutWindowMinutes], [10, 5, 90, 120]);
    assert.ok((await admin.put('/api/settings/policy').send({ ...attendance, lateGraceMinutes: 2.5 }).expect(422)).body.error.fields.lateGraceMinutes);
    // How long the attendance snackbar stays: 8 seconds unless set, 2–120.
    assert.equal(saved.attendanceSnackbarSeconds, 8);
    assert.equal((await admin.put('/api/settings/policy').send({ ...attendance, attendanceSnackbarSeconds: 20 }).expect(200)).body.data.attendanceSnackbarSeconds, 20);
    assert.ok((await admin.put('/api/settings/policy').send({ ...attendance, attendanceSnackbarSeconds: 1 }).expect(422)).body.error.fields.attendanceSnackbarSeconds);
    const badDays = { baseLeaveCredits: 3, workingDayThresholdPerPeriod: 12, licenseExpiryWarningDays: 0 };
    assert.ok((await admin.put('/api/settings/policy').send(badDays).expect(422)).body.error.fields.licenseExpiryWarningDays);
    assert.ok((await admin.put('/api/settings/policy').send({ baseLeaveCredits: -1, workingDayThresholdPerPeriod: 0 }).expect(422)).body.error.fields.baseLeaveCredits);
  });
});

describe('npm run set-password', () => {
  it('sets a new password, skips the rules only when asked, and signs the account out everywhere', async () => {
    const mongoose = (await import('mongoose')).default;
    const { User } = await import('../src/models/index.js');
    const { setPassword } = await import('../src/services/userService.js');
    const user = await User.findOne({ username: 'user' }).lean();
    const sessions = mongoose.connection.collection('sessions');
    // As connect-mongo stores them: the session as JSON text.
    await sessions.insertMany([
      { _id: 'a', session: JSON.stringify({ cookie: {}, userId: String(user._id) }) },
      { _id: 'b', session: JSON.stringify({ cookie: {}, userId: String(user._id) }) },
      { _id: 'c', session: JSON.stringify({ cookie: {}, userId: 'someone-else' }) },
    ]);

    await assert.rejects(setPassword('user', 'abc'), (error) => Boolean(error.fields?.password));
    assert.equal(await sessions.countDocuments(), 3); // refused: nothing changed

    const result = await setPassword('USER', 'abc', { allowWeak: true });
    assert.match(result.weak, /at least 8/);
    assert.equal(result.sessionsEnded, 2);
    assert.deepEqual((await sessions.find().toArray()).map((s) => s._id), ['c']);
    await ctx.signIn('user', 'abc');
    await ctx.request().post('/api/auth/login').send({ username: 'user', password: 'user1234' }).expect(401);

    await sessions.deleteMany({});
  });
});
