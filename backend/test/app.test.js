import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Employee } from '../src/models/index.js';
import { startTestApp } from './helpers.js';

let ctx;
let admin;

before(async () => {
  ctx = await startTestApp();
  admin = await ctx.signIn();
});
after(() => ctx.stop());

describe('app', () => {
  it('reports health with the database state', async () => {
    const res = await ctx.request().get('/api/health').expect(200);
    assert.deepEqual(res.body, { status: 'ok', database: 'connected' });
  });

  it('answers unknown routes with the standard 404 body (401 before signing in — routes are not revealed)', async () => {
    const res = await admin.get('/api/nope').expect(404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    await ctx.request().get('/api/nope').expect(401);
  });

  it('rejects malformed and oversized JSON bodies', async () => {
    const malformed = await admin.post('/api/departments').set('Content-Type', 'application/json').send('{"name":').expect(400);
    assert.equal(malformed.body.error.code, 'BAD_REQUEST');
    const huge = await admin.put('/api/settings/print').send({ headerImage: 'x'.repeat(11 * 1024 * 1024) }).expect(413);
    assert.equal(huge.body.error.code, 'PAYLOAD_TOO_LARGE');
  });

  it('allows CORS only for the configured frontend origin', async () => {
    const allowed = await ctx.request().get('/api/health').set('Origin', 'http://localhost:5173');
    assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true');
    const denied = await ctx.request().get('/api/health').set('Origin', 'https://evil.example');
    assert.equal(denied.headers['access-control-allow-origin'], undefined);
  });

  it('turns unexpected database errors into a generic 500 without leaking details', async () => {
    const original = Employee.countDocuments;
    Employee.countDocuments = () => Promise.reject(new Error('connection to secret-host:27017 lost'));
    try {
      const res = await admin.get('/api/employees').expect(500);
      assert.deepEqual(res.body, { error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } });
      assert.ok(!JSON.stringify(res.body).includes('secret-host'));
    } finally {
      Employee.countDocuments = original;
    }
  });

  it('never exposes Mongo internals in responses', async () => {
    const res = await admin.get('/api/employees?limit=1').expect(200);
    const [employee] = res.body.data;
    assert.ok(!('_id' in employee) && !('__v' in employee) && !('createdAt' in employee));
    assert.equal(res.headers['x-powered-by'], undefined);
  });
});
