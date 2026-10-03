import { ADMIN_ROLE, PAGE_ACTIONS } from '../lib/domain.js';
import { conflict, notFound } from '../lib/httpErrors.js';
import { CASE_INSENSITIVE } from '../lib/serialize.js';
import { Checker } from '../lib/validation.js';
import { Role, User } from '../models/index.js';

/**
 * Roles and the access matrix: { [role]: { [pageKey]: { view, add, edit, delete } } }. Each
 * role's row is stored on its own Role document. Admin is built in — always first, never
 * renamed/deleted, and never limited by the matrix (so someone can always fix it).
 */

/** Role names, Admin first, then in creation order. */
export async function listRoles() {
  const roles = await Role.find({}, { name: 1 }).sort({ createdAt: 1, _id: 1 }).lean();
  return [ADMIN_ROLE, ...roles.map((r) => r.name).filter((name) => name !== ADMIN_ROLE)];
}

async function validateName(body, currentName) {
  const check = new Checker();
  const name = check.string(body.name, 'name', { required: true, max: 60, requiredMessage: 'Enter a role name.' });
  check.done('Unable to save role.');
  // Case-insensitive: "nurse" clashes with "Nurse" — unless it's the role being renamed itself.
  const same = await Role.findOne({ name }).collation(CASE_INSENSITIVE).lean();
  const clash = name.toLowerCase() === ADMIN_ROLE.toLowerCase() || (same && same.name !== currentName);
  if (clash) check.error('name', 'That role already exists.');
  check.done('Unable to save role.');
  return name;
}

export async function createRole(body) {
  const name = await validateName(body, null);
  await Role.create({ name, privileges: {} });
  return name;
}

/** Renames the role on its users too (they hold it by name). */
export async function renameRole(from, body) {
  if (from === ADMIN_ROLE) throw conflict("Admin is built in and can't be renamed.");
  const role = await Role.findOne({ name: from });
  if (!role) throw notFound('Role');
  const to = await validateName(body, from);
  if (to === from) return to;
  role.name = to;
  await role.save();
  await User.updateMany({ role: from }, { role: to });
  return to;
}

export async function deleteRole(name) {
  if (name === ADMIN_ROLE) throw conflict("Admin is built in and can't be deleted.");
  const role = await Role.findOne({ name });
  if (!role) throw notFound('Role');
  if (await User.exists({ role: name })) throw conflict('Users still have this role — reassign them first.');
  await role.deleteOne();
}

/**
 * The whole matrix, or — with `onlyRole` — just that role's row (what a user who can't manage
 * Users gets: enough for the app to know what they may do, nothing about other roles).
 */
export async function getAccessMatrix({ onlyRole } = {}) {
  const filter = onlyRole ? { name: onlyRole } : { name: { $ne: ADMIN_ROLE } };
  const roles = await Role.find(filter, { name: 1, privileges: 1 }).lean();
  return Object.fromEntries(roles.map((r) => [r.name, r.privileges ?? {}]));
}

/** Only known pages and actions are kept; adding/editing/deleting implies view (as in the UI). */
function cleanPrivileges(rows = {}) {
  const out = {};
  for (const [pageKey, actions] of Object.entries(PAGE_ACTIONS)) {
    const row = rows?.[pageKey];
    if (!row || typeof row !== 'object') continue;
    const ticks = Object.fromEntries(actions.map((action) => [action, row[action] === true]));
    if (actions.some((a) => a !== 'view' && ticks[a])) ticks.view = true;
    if (Object.values(ticks).some(Boolean)) out[pageKey] = ticks;
  }
  return out;
}

/** Replaces the whole matrix. Rows for unknown roles (and Admin) are ignored. */
export async function updateAccessMatrix(body) {
  const check = new Checker();
  const matrix = check.object(body.matrix, 'matrix');
  check.done('Unable to save the access matrix.');

  const roles = await Role.find({ name: { $ne: ADMIN_ROLE } });
  for (const role of roles) {
    role.privileges = cleanPrivileges(matrix[role.name]);
    role.markModified('privileges');
    await role.save();
  }
  return getAccessMatrix();
}
