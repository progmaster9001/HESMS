import * as departments from '../services/departmentService.js';
import * as positions from '../services/positionService.js';
import * as salaryClassifications from '../services/salaryClassificationService.js';
import * as shiftCodes from '../services/shiftCodeService.js';
import * as statuses from '../services/statusService.js';
import { departmentScope } from '../services/common.js';

/**
 * Reference lists: departments, positions, salary classifications, statuses and shift codes.
 * Controllers only translate HTTP ↔ service calls; rules live in the services.
 */

export const listDepartments = async (_req, res) => res.json({ data: await departments.listDepartments() });
export const createDepartment = async (req, res) =>
  res.status(201).json({ data: await departments.createDepartment(req.body, await departmentScope(req.user)) });
export const updateDepartment = async (req, res) =>
  res.json({ data: await departments.updateDepartment(req.params.id, req.body, await departmentScope(req.user)) });
export const deleteDepartment = async (req, res) => {
  await departments.deleteDepartment(req.params.id, await departmentScope(req.user));
  res.status(204).end();
};

export const listPositions = async (_req, res) => res.json({ data: await positions.listPositions() });
export const createPosition = async (req, res) => res.status(201).json({ data: await positions.createPosition(req.body) });
export const updatePosition = async (req, res) => res.json({ data: await positions.updatePosition(req.params.id, req.body) });
export const deletePosition = async (req, res) => {
  await positions.deletePosition(req.params.id);
  res.status(204).end();
};

export const listSalaryClassifications = async (_req, res) =>
  res.json({ data: await salaryClassifications.listSalaryClassifications() });
export const createSalaryClassification = async (req, res) =>
  res.status(201).json({ data: await salaryClassifications.createSalaryClassification(req.body) });
export const updateSalaryClassification = async (req, res) =>
  res.json({ data: await salaryClassifications.updateSalaryClassification(req.params.id, req.body) });
export const deleteSalaryClassification = async (req, res) => {
  await salaryClassifications.deleteSalaryClassification(req.params.id);
  res.status(204).end();
};

export const listStatuses = async (_req, res) => res.json({ data: await statuses.listStatuses() });
export const createStatus = async (req, res) => res.status(201).json({ data: await statuses.createStatus(req.body) });
export const updateStatus = async (req, res) => res.json({ data: await statuses.updateStatus(req.params.id, req.body) });
export const deleteStatus = async (req, res) => {
  await statuses.deleteStatus(req.params.id);
  res.status(204).end();
};

export const listShiftCodes = async (_req, res) => res.json({ data: await shiftCodes.listShiftCodes() });
export const createShiftCode = async (req, res) => res.status(201).json({ data: await shiftCodes.createShiftCode(req.body) });
export const updateShiftCode = async (req, res) => res.json({ data: await shiftCodes.updateShiftCode(req.params.id, req.body) });
export const deleteShiftCode = async (req, res) => {
  await shiftCodes.deleteShiftCode(req.params.id);
  res.status(204).end();
};
