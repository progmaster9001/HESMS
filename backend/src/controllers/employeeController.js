import { departmentScope } from '../services/common.js';
import * as employees from '../services/employeeService.js';

/** Department scope always comes from the signed-in user (server-side), never from the request. */

export const listEmployees = async (req, res) => res.json(await employees.listEmployees(req.query, await departmentScope(req.user)));

export const getEmployee = async (req, res) =>
  res.json({ data: await employees.getEmployee(req.params.id, await departmentScope(req.user)) });

export const createEmployee = async (req, res) =>
  res.status(201).json({ data: await employees.createEmployee(req.body, await departmentScope(req.user)) });

export const updateEmployee = async (req, res) =>
  res.json({ data: await employees.updateEmployee(req.params.id, req.body, await departmentScope(req.user)) });

export const deleteEmployee = async (req, res) => {
  await employees.deleteEmployee(req.params.id, await departmentScope(req.user));
  res.status(204).end();
};
