import { closeSessionStreams } from '../lib/changeFeed.js';
import { logger } from '../lib/logger.js';
import { User } from '../models/index.js';
import { DEACTIVATED_MESSAGE, verifyCredentials } from '../services/authService.js';

const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
const destroy = (req) => new Promise((resolve) => req.session.destroy(() => resolve()));

/** POST /auth/login — starts a fresh session (new id, so a pre-login session id can't be fixated). */
export async function login(req, res) {
  const user = await verifyCredentials(req.body?.username, req.body?.password);
  await regenerate(req);
  req.session.userId = String(user._id);
  logger.info(`User ${user._id} signed in`);
  res.json({ data: user });
}

/** POST /auth/logout — always succeeds, signed in or not. Also ends the session's live-update streams. */
export async function logout(req, res) {
  closeSessionStreams(req.sessionID);
  await destroy(req);
  res.clearCookie(req.app.get('sessionCookieName'));
  res.status(204).end();
}

/** GET /auth/me — the signed-in user, or 401 (the frontend treats that as "signed out"). */
export async function me(req, res) {
  const user = req.session?.userId ? await User.findById(req.session.userId) : null;
  if (!user || user.active === false) {
    if (req.session?.userId) await destroy(req);
    const message = user ? DEACTIVATED_MESSAGE : 'Please sign in.';
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message } });
  }
  res.json({ data: user });
}
