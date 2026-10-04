import bcrypt from 'bcryptjs';
import { forbidden, unauthorized } from '../lib/httpErrors.js';
import { CASE_INSENSITIVE } from '../lib/serialize.js';
import { User } from '../models/index.js';

// Compared against when the username doesn't exist, so a wrong username takes as long as a wrong
// password (no timing hint about which accounts exist).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

/** What a deactivated user is told, at sign-in and if a session of theirs is still open. */
export const DEACTIVATED_MESSAGE = 'User deactivated. Please contact the system administrator.';

/**
 * The user for these credentials, or a 401 with one generic message (never says which half was
 * wrong). Usernames are case-insensitive; passwords are compared against the bcrypt hash. Only once
 * the password is right does a deactivated account get its own message (403), so the message
 * can't be used to find out which accounts exist.
 */
export async function verifyCredentials(username, password) {
  const name = typeof username === 'string' ? username.trim() : '';
  const secret = typeof password === 'string' ? password : '';
  const user = name && secret ? await User.findOne({ username: name }).collation(CASE_INSENSITIVE) : null;
  const matches = await bcrypt.compare(secret, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) throw unauthorized('Incorrect username or password.');
  if (user.active === false) throw forbidden(DEACTIVATED_MESSAGE);
  return user;
}
