import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

let ctx;
let dir;
before(async () => {
  ctx = await startTestApp();
  dir = mkdtempSync(path.join(tmpdir(), 'hhesms-branding-'));
});
after(async () => {
  delete process.env.BRANDING_DIR;
  rmSync(dir, { recursive: true, force: true });
  await ctx.stop();
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

describe('branding set by the setup', () => {
  it('reads the name and logo from BRANDING_DIR, for anyone (the sign-in page)', async () => {
    process.env.BRANDING_DIR = dir;
    // Nothing there yet: no name, the app's own icon.
    assert.deepEqual((await ctx.request().get('/api/settings/branding').expect(200)).body.data, { appName: '', logoImage: '' });
    await ctx.request().get('/api/settings/branding/logo').expect(404);

    writeFileSync(path.join(dir, 'name.txt'), '\uFEFF  Hofileña Hospital \r\n', 'utf8');
    writeFileSync(path.join(dir, 'logo.png'), PNG);
    utimesSync(path.join(dir, 'logo.png'), new Date('2026-10-01T00:00:00Z'), new Date('2026-10-01T00:00:00Z'));
    const { appName, logoImage } = (await ctx.request().get('/api/settings/branding').expect(200)).body.data;
    assert.equal(appName, 'Hofileña Hospital');
    assert.match(logoImage, /^\/api\/settings\/branding\/logo\?v=\d+$/);

    const logo = await ctx.request().get('/api/settings/branding/logo').buffer(true).parse((res, done) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    assert.equal(logo.headers['content-type'], 'image/png');
    assert.match(logo.headers['cache-control'], /immutable/);
    assert.deepEqual(logo.body, PNG);
  });

  it('without BRANDING_DIR, keeps what older versions saved in the database', async () => {
    delete process.env.BRANDING_DIR;
    const { Setting } = await import('../src/models/index.js');
    await Setting.updateOne({ _id: 'branding' }, { $set: { value: { appName: 'Old Name', logoImage: '' } } }, { upsert: true });
    assert.equal((await ctx.request().get('/api/settings/branding').expect(200)).body.data.appName, 'Old Name');
  });
});
