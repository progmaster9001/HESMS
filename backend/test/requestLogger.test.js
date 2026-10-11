import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it, mock } from 'node:test';
import { logger } from '../src/lib/logger.js';
import { requestLogger } from '../src/middleware/requestLogger.js';

/** One request through the logger: what it logged, at which level. */
function logged(path, statusCode, method = 'GET') {
  const calls = [];
  for (const level of ['info', 'warn', 'error']) mock.method(logger, level, (line) => calls.push([level, line]));
  const res = Object.assign(new EventEmitter(), { statusCode });
  requestLogger({ method, baseUrl: '/api', path }, res, () => {});
  res.emit('finish');
  mock.restoreAll();
  return calls;
}

describe('request log', () => {
  it('leaves out health checks that pass, keeps ones that fail and everything else', () => {
    assert.deepEqual(logged('/health', 200), []);
    const failing = logged('/health', 503);
    assert.equal(failing[0][0], 'error');
    assert.match(failing[0][1], /^GET \/api\/health 503 /);
    assert.match(logged('/employees', 200)[0][1], /^GET \/api\/employees 200 /);
    assert.equal(logged('/employees', 404)[0][0], 'warn');
  });
});
