import { can } from '../middleware/auth.js';
import { departmentScope } from '../services/common.js';
import * as employees from '../services/employeeService.js';
import { sendStoredFile } from './fileController.js';

/** Department scope always comes from the signed-in user (server-side), never from the request. */

// The list is open to every signed-in user (the dashboard and schedules need the roster), but
// only roles that may view the Employees pages get full records.
export const listEmployees = async (req, res) =>
  res.json(
    await employees.listEmployees(req.query, await departmentScope(req.user), { fullRecords: can(req, 'employees', 'view') })
  );

/** GET /employees/:id/photo — the ID picture for avatars (see employeeService.openEmployeePhoto). */
export const getEmployeePhoto = async (req, res) =>
  sendStoredFile(res, await employees.openEmployeePhoto(req.params.id, await departmentScope(req.user)));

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
