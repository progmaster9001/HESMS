import { logger } from './logger.js';

/**
 * Live updates for every open app: after a successful write, connected clients are told WHICH
 * kinds of data changed — e.g. `{ resources: ['schedules', 'shifts'] }` — and each refetches
 * those through the normal (permission-checked) API. No record data travels on this channel,
 * so nobody learns anything they couldn't already read.
 *
 * Transport: Server-Sent Events on GET /api/events (one long-lived response per open tab).
 * `by` is the writer's client id (X-Client-Id header), so the tab that made the change can skip
 * the refetch it already did.
 *
 * The client list lives in this process. If the API ever runs as several processes, publish
 * through a shared channel (e.g. MongoDB change streams or Redis pub/sub) instead.
 */

const clients = new Set(); // { res, sessionId }
const HEARTBEAT_MS = 25_000; // keeps proxies and phones from dropping an idle connection

const CLIENT_ID = /^[A-Za-z0-9-]{1,64}$/;
export const clientIdOf = (req) => {
  const id = req.get('X-Client-Id') ?? req.query.clientId;
  return typeof id === 'string' && CLIENT_ID.test(id) ? id : null;
};

/** GET /api/events — holds the response open and streams change notices to it. */
export function streamChanges(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // tell nginx-style proxies not to buffer the stream
  });
  res.flushHeaders();
  res.write('retry: 5000\n\n'); // how long the browser waits before reconnecting

  const client = { res, sessionId: req.sessionID };
  clients.add(client);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(client);
  });
}

/** Tells every connected client that `resources` changed. */
export function publishChange(resources, { by = null } = {}) {
  if (clients.size === 0) return;
  const message = `event: change\ndata: ${JSON.stringify({ resources, by })}\n\n`;
  for (const { res } of clients) {
    try {
      res.write(message);
    } catch (error) {
      logger.warn(`Could not notify a live-update client: ${error.message}`);
    }
  }
}

/** Ends the live-update streams of a session that just signed out. */
export function closeSessionStreams(sessionId) {
  for (const client of clients) {
    if (client.sessionId === sessionId) {
      client.res.end();
      clients.delete(client);
    }
  }
}

/**
 * Route middleware: once the response has gone out successfully (2xx), announce that
 * `resources` changed. Failed writes announce nothing.
 *
 *   api.post('/schedules', allow('schedule', 'add'), announces('schedules', 'shifts'), createSchedule);
 */
export const announces = (...resources) => (req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300) publishChange(resources, { by: clientIdOf(req) });
  });
  next();
};
