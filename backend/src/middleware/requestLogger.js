import { logger } from '../lib/logger.js';

/**
 * One line per request: method, path, status, duration. The query string and body are never
 * logged — they can carry search terms (names) and passwords. A health check that passes isn't
 * logged: the Server Manager asks every few seconds, which would bury everything else; one that
 * fails (503: no database) is.
 */
export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const path = `${req.baseUrl}${req.path}`;
    if (path === '/api/health' && res.statusCode < 400) return;
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const line = `${req.method} ${path} ${res.statusCode} ${ms.toFixed(1)}ms`;
    if (res.statusCode >= 500) logger.error(line);
    else if (res.statusCode >= 400) logger.warn(line);
    else logger.info(line);
  });
  next();
}
