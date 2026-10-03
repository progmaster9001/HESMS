import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

let ctx;
let server;
let base;

before(async () => {
  ctx = await startTestApp();
  server = ctx.app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await ctx.stop();
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Signs in and returns the session cookie. */
async function sessionCookie(username = 'admin', password = 'admin123') {
  const res = await ctx.request().post('/api/auth/login').send({ username, password }).expect(200);
  return res.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ');
}

/** Opens GET /api/events and collects the `change` events it receives. */
function openStream(cookie) {
  const stream = { events: [], status: null, ended: false };
  stream.request = http.get(`${base}/api/events`, { headers: cookie ? { cookie } : {} }, (res) => {
    stream.status = res.statusCode;
    let buffer = '';
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buffer += chunk;
      const messages = buffer.split('\n\n');
      buffer = messages.pop();
      for (const message of messages) {
        const data = message.split('\n').find((line) => line.startsWith('data: '));
        if (message.includes('event: change') && data) stream.events.push(JSON.parse(data.slice(6)));
      }
    });
    res.on('end', () => (stream.ended = true));
  });
  return stream;
}

describe('live updates (GET /api/events)', () => {
  it('requires a session', async () => {
    const stream = openStream(null);
    await wait(300);
    assert.equal(stream.status, 401);
  });

  it('announces successful writes with the writer’s client id — and not failed ones', async () => {
    const cookie = await sessionCookie();
    const stream = openStream(cookie);
    await wait(300);
    assert.equal(stream.status, 200);

    await ctx.request().post('/api/departments').set('Cookie', cookie).set('X-Client-Id', 'tab-a').send({ name: 'Pharmacy' }).expect(201);
    await ctx.request().post('/api/departments').set('Cookie', cookie).send({ name: '' }).expect(422); // no event
    await wait(300);

    assert.deepEqual(stream.events, [{ resources: ['departments'], by: 'tab-a' }]);
    stream.request.destroy();
  });

  it('reaches every connected client, and closes a session’s streams on sign-out', async () => {
    const adminCookie = await sessionCookie();
    const userCookie = await sessionCookie('user', 'user1234');
    const adminStream = openStream(adminCookie);
    const userStream = openStream(userCookie);
    await wait(300);

    const departments = (await ctx.request().get('/api/departments').set('Cookie', adminCookie)).body.data;
    const accounting = departments.find((d) => d.name === 'Accounting');
    const members = (await ctx.request().get(`/api/employees?department=${accounting.id}`).set('Cookie', adminCookie)).body.data;
    await ctx.request()
      .post('/api/schedules')
      .set('Cookie', adminCookie)
      .send({ departmentId: accounting.id, year: 2026, month: 0, period: 1, name: 'Live', employeeIds: [members[0].id] })
      .expect(201);
    await wait(300);
    assert.deepEqual(userStream.events.at(-1), { resources: ['schedules', 'shifts'], by: null });
    assert.deepEqual(adminStream.events.at(-1), { resources: ['schedules', 'shifts'], by: null });

    await ctx.request().post('/api/auth/logout').set('Cookie', userCookie).expect(204);
    await wait(300);
    assert.equal(userStream.ended, true);
    assert.equal(adminStream.ended, false);
    adminStream.request.destroy();
  });
});
