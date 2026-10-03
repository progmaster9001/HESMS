import * as access from '../services/accessControlService.js';
import * as users from '../services/userService.js';

export const listUsers = async (_req, res) => res.json({ data: await users.listUsers() });
export const createUser = async (req, res) => res.status(201).json({ data: await users.createUser(req.body) });
export const updateUser = async (req, res) => res.json({ data: await users.updateUser(req.params.id, req.body) });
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

export const getAccessMatrix = async (_req, res) => res.json({ data: await access.getAccessMatrix() });
export const updateAccessMatrix = async (req, res) => res.json({ data: await access.updateAccessMatrix(req.body) });
