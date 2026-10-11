import cors from 'cors';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import { config } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createDeviceRouter } from './routes/deviceRoutes.js';
import { createApiRouter } from './routes/index.js';

export const SESSION_COOKIE = 'hhesms.sid';
const SESSION_HOURS = 8;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * The Express application (without listening — server.js does that, tests use it directly).
 * `sessionStore` persists sessions (MongoDB in production; express-session's MemoryStore if
 * omitted, which only tests should do).
 */
export function createApp({ sessionStore } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));

  // Only the configured frontend origin(s) may call the API from a browser, with cookies.
  // Requests without an Origin header (curl, server-to-server, same-origin) aren't CORS at all.
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || config.clientOrigins.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Accept', 'X-Client-Id'], // X-Client-Id: see lib/changeFeed.js
      maxAge: 600,
    })
  );

  // Attendance devices (fingerprint and face terminals) push punches here; they poll every few seconds, so
  // they're kept out of the request log and never get a session (see routes/deviceRoutes.js).
  app.use('/iclock', createDeviceRouter());

  // Settings carry inline images (data URLs), hence the generous limit; uploads go through /files.
  app.use(express.json({ limit: '10mb' }));
  app.use(requestLogger);

  app.set('sessionCookieName', SESSION_COOKIE);
  app.use(
    session({
      name: SESSION_COOKIE,
      secret: config.sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false, // no cookie until someone signs in
      rolling: true, // activity extends the session
      cookie: {
        httpOnly: true,
        sameSite: 'lax', // not sent on cross-site POSTs — blocks CSRF from other sites
        secure: config.cookieSecure,
        maxAge: SESSION_HOURS * 60 * 60 * 1000,
      },
    })
  );

  // Behind a reverse proxy, /api is only for requests the proxy passes on (see config.apiLocalOnly).
  // The socket's own address is checked — not req.ip, which trusts X-Forwarded-For.
  if (config.apiLocalOnly) {
    app.use('/api', (req, res, next) => {
      if (LOOPBACK.has(req.socket.remoteAddress)) return next();
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Open HHESMS at its https:// address.' } });
    });
  }
  app.use('/api', createApiRouter());
  app.use('/api', notFoundHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
