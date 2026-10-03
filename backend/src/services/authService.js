import bcrypt from 'bcryptjs';
import { unauthorized } from '../lib/httpErrors.js';
import { CASE_INSENSITIVE } from '../lib/serialize.js';
import { User } from '../models/index.js';

// Compared against when the username doesn't exist, so a wrong username takes as long as a wrong
// password (no timing hint about which accounts exist).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

/**
 * The user for these credentials, or a 401 with one generic message (never says which half was
 * wrong). Usernames are case-insensitive; passwords are compared against the bcrypt hash.
 */
export async function verifyCredentials(username, password) {
  const name = typeof username === 'string' ? username.trim() : '';
  const secret = typeof password === 'string' ? password : '';
  const user = name && secret ? await User.findOne({ username: name }).collation(CASE_INSENSITIVE) : null;
  const matches = await bcrypt.compare(secret, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) throw unauthorized('Incorrect username or password.');
  return user;
}
