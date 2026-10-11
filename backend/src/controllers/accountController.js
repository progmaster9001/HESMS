import { can } from '../middleware/auth.js';
import * as access from '../services/accessControlService.js';
import * as users from '../services/userService.js';

export const listUsers = async (_req, res) => res.json({ data: await users.listUsers() });
export const createUser = async (req, res) => res.status(201).json({ data: await users.createUser(req.body, req.user) });
export const updateUser = async (req, res) =>
  res.json({ data: await users.updateUser(req.params.id, req.body, req.user, { keepSessionId: req.sessionID }) });
export const deleteUser = async (req, res) => {
  await users.deleteUser(req.params.id, req.user);
  res.status(204).end();
};

export const listRoles = async (_req, res) => res.json({ data: await access.listRoles() });
export const createRole = async (req, res) => res.status(201).json({ data: await access.createRole(req.body) });
export const renameRole = async (req, res) => res.json({ data: await access.renameRole(req.params.name, req.body) });
export const deleteRole = async (req, res) => {
  await access.deleteRole(req.params.name);
  res.status(204).end();
};

// Every page needs the signed-in role's own privileges; only Users managers see other roles' rows.
export const getAccessMatrix = async (req, res) =>
  res.json({ data: await access.getAccessMatrix(can(req, 'users', 'view') ? {} : { onlyRole: req.user.role }) });
export const updateAccessMatrix = async (req, res) => res.json({ data: await access.updateAccessMatrix(req.body) });
