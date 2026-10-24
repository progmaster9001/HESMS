import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { ADMIN_ROLE, USERNAME_PATTERN } from '../lib/domain.js';
import { conflict, forbidden, notFound, validationError } from '../lib/httpErrors.js';
import { passwordProblem } from '../lib/passwords.js';
import { CASE_INSENSITIVE } from '../lib/serialize.js';
import { Checker } from '../lib/validation.js';
import { Department, Role, Status, User } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

const BCRYPT_ROUNDS = 12;
export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

export const listUsers = () => User.find().sort({ createdAt: 1, _id: 1 });

// Active Admins only: a deactivated Admin can't sign in to manage anything.
const adminCount = () => User.countDocuments({ role: ADMIN_ROLE, active: { $ne: false } });

async function validate(body, existing, currentUser = null) {
  const check = new Checker();
  const name = check.string(body.name, 'name', { required: true, max: 120, requiredMessage: 'Enter a name.' });
  const email = check.string(body.email, 'email', { max: 200 }).toLowerCase();
  const username = check.string(body.username, 'username', { required: true, max: 60, requiredMessage: 'Enter a username.' });
  // A new user needs a password; when editing, blank keeps the current one. Never trimmed.
  const password = check.string(body.password, 'password', { max: 200, trim: false });
  const role = check.string(body.role, 'role', { required: true, max: 60, requiredMessage: 'Choose a role.' });
  const scope = check.object(body.scope, 'scope');
  const limited = check.boolean(scope.limited, 'departments') && role !== ADMIN_ROLE; // Admins are never limited
  const departmentIds = limited ? check.ids(scope.departmentIds, 'departments') : [];
  // Admins can always change past schedules, so the flag is only stored for everyone else.
  const canUnlockPastSchedules = check.boolean(body.canUnlockPastSchedules, 'canUnlockPastSchedules') && role !== ADMIN_ROLE;
  // Admins can always fix attendance, so this one too is only stored for everyone else.
  const canFixAttendance = check.boolean(body.canFixAttendance, 'canFixAttendance') && role !== ADMIN_ROLE;
  // Deactivated users can't sign in. Not sent: unchanged (active for a new user).
  const active = check.boolean(body.active, 'active', existing ? existing.active !== false : true);
  // The password rules (length, a letter and a number, …) can be skipped for an account — any 1–200
  // characters, like `npm run set-password -- --allow-weak` — but never for an Admin.
  const skipPasswordRules = check.boolean(body.skipPasswordRules, 'skipPasswordRules');

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) check.error('email', 'Enter a valid email address.');
  if (username && !USERNAME_PATTERN.test(username)) check.error('username', 'Use letters, numbers, dots, dashes or underscores only.');
  if (!existing || password !== '') {
    if (skipPasswordRules && role === ADMIN_ROLE) {
      check.error('password', 'Admin accounts must meet the password requirements.');
    } else if (skipPasswordRules) {
      if (password === '') check.error('password', 'Enter a password.');
    } else {
      const problem = passwordProblem(password, { username });
      if (problem) check.error('password', problem);
    }
  }
  if (limited && departmentIds.length === 0) check.error('departments', 'Choose at least one department.');
  check.done('Unable to save user.');

  const excludeId = existing?._id;
  if (await isTaken(User, 'email', email, { excludeId })) check.error('email', 'That email is already in use.');
  if (await isTaken(User, 'username', username, { excludeId })) check.error('username', 'That username is already taken.');
  if (role !== ADMIN_ROLE && !(await Role.exists({ name: role }))) check.error('role', 'Choose a role.');
  const wasActiveAdmin = existing?.role === ADMIN_ROLE && existing.active !== false;
  if (wasActiveAdmin && role !== ADMIN_ROLE && (await adminCount()) <= 1) {
    check.error('role', 'This is the only Admin — make someone else an Admin before changing this role.');
  }
  if (existing && !active && currentUser && String(existing._id) === String(currentUser._id)) {
    check.error('active', "You can't deactivate the account you're signed in with.");
  } else if (wasActiveAdmin && role === ADMIN_ROLE && !active && (await adminCount()) <= 1) {
    check.error('active', 'This is the only active Admin — make someone else an Admin before deactivating it.');
  }
  if (departmentIds.length > 0 && (await Department.countDocuments({ _id: { $in: departmentIds } })) !== departmentIds.length) {
    check.error('departments', 'Some of those departments no longer exist.');
  }
  check.done('Unable to save user.');

  const fields = { name, email, username, role, scope: { limited, departmentIds }, canUnlockPastSchedules, canFixAttendance, active };
  if (password) fields.passwordHash = await hashPassword(password);
  return fields;
}

/**
 * Records the app can't work without, created if missing: the two statuses the scheduling and
 * resignation rules look up by name. Returns the names it created. Used by `npm run create-admin`
 * so a brand-new production database is usable without loading the sample data.
 */
export async function ensureEssentialRecords() {
  const essentials = [
    { name: 'Active', color: 'green', includedInScheduling: true, assignablePositionDepartment: true },
    { name: 'Resigned', color: 'gray', includedInScheduling: false, assignablePositionDepartment: true, endsEmployment: true },
  ];
  const created = [];
  for (const status of essentials) {
    if (!(await Status.exists({ name: status.name }).collation(CASE_INSENSITIVE))) {
      await Status.create(status);
      created.push(`status "${status.name}"`);
    }
  }
  return created;
}

/**
 * Sets a new password for an existing account, and reactivates it if it was deactivated (account
 * recovery via `npm run create-admin`).
 */
export async function resetPassword(username, password) {
  const user = await User.findOne({ username }).collation(CASE_INSENSITIVE);
  if (!user) throw notFound('User');
  const problem = passwordProblem(password, { username: user.username });
  if (problem) throw validationError({ password: problem }, 'Unable to reset password.');
  user.passwordHash = await hashPassword(password);
  user.active = true;
  await user.save();
  return user;
}

/**
 * `npm run set-password`: gives any account a new password and signs it out everywhere (so anyone
 * signed in with the old one is out). The password must pass the usual rules — unless `allowWeak`,
 * which only requires 1–200 characters (an administrator's deliberate choice, from the server's
 * command line). A deactivated account stays deactivated. Returns `{ user, weak, sessionsEnded }`,
 * `weak` being the rule it didn't meet, if any.
 */
export async function setPassword(username, password, { allowWeak = false } = {}) {
  const user = await User.findOne({ username }).collation(CASE_INSENSITIVE);
  if (!user) throw notFound('User');
  if (typeof password !== 'string' || password.length === 0 || password.length > 200) {
    throw validationError({ password: 'Password must be 1–200 characters.' }, 'Unable to set the password.');
  }
  const weak = passwordProblem(password, { username: user.username });
  if (weak && !allowWeak) throw validationError({ password: weak }, 'Unable to set the password.');
  user.passwordHash = await hashPassword(password);
  await user.save();
  return { user, weak, sessionsEnded: await endSessions(user._id) };
}

/**
 * Signs a user out on every device: deletes their sessions (stored by connect-mongo in `sessions`,
 * as JSON text holding their userId). Returns how many there were.
 */
async function endSessions(userId, { except = null } = {}) {
  const id = String(userId);
  const filter = { $or: [{ session: { $regex: `"userId":"${id}"` } }, { 'session.userId': id }] };
  if (except) filter._id = { $ne: except };
  const { deletedCount } = await mongoose.connection.collection('sessions').deleteMany(filter);
  return deletedCount;
}

/*
 * Managing users is a privilege other roles can be given (Users › Access matrix), but Admin
 * accounts stay in Admins' hands: only an Admin can make someone an Admin, or change, reset the
 * password of or delete an Admin account. And nobody but an Admin changes their own role,
 * departments or special permissions — otherwise "can edit users" would be a way to become one.
 */
const isAdmin = (user) => user?.role === ADMIN_ROLE;

function assertMayManage(currentUser, target, fields) {
  if (!currentUser || isAdmin(currentUser)) return;
  if (isAdmin(target) || fields?.role === ADMIN_ROLE) throw forbidden('Only an Admin can create, change or delete Admin accounts.');
  if (target && fields && String(target._id) === String(currentUser._id)) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const scopeOf = (u) => ({ limited: Boolean(u.scope?.limited), departmentIds: (u.scope?.departmentIds ?? []).map(String).sort() });
    if (
      fields.role !== target.role ||
      !same(scopeOf(fields), scopeOf(target)) ||
      fields.canUnlockPastSchedules !== Boolean(target.canUnlockPastSchedules) ||
      fields.canFixAttendance !== Boolean(target.canFixAttendance)
    ) {
      throw forbidden("Only an Admin can change your own role, departments or special permissions.");
    }
  }
}

export async function createUser(body, currentUser = null) {
  const fields = await validate(body, null);
  assertMayManage(currentUser, null, fields);
  return User.create(fields);
}

/**
 * A new password signs the account out everywhere else (whoever had the old one included); the
 * session making the change, `keepSessionId`, stays signed in.
 */
export async function updateUser(id, body, currentUser = null, { keepSessionId = null } = {}) {
  const user = await findByIdOr404(User, id, 'User');
  const fields = await validate(body, user, currentUser);
  assertMayManage(currentUser, user, fields);
  user.set(fields);
  await user.save();
  if (fields.passwordHash) await endSessions(user._id, { except: keepSessionId });
  return user;
}

export async function deleteUser(id, currentUser) {
  const user = await findByIdOr404(User, id, 'User');
  if (String(user._id) === String(currentUser._id)) throw conflict("You can't delete the account you're signed in with.");
  assertMayManage(currentUser, user, null);
  if (user.role === ADMIN_ROLE && user.active !== false && (await adminCount()) <= 1) throw conflict("You can't delete the only Admin.");
  await user.deleteOne();
}
