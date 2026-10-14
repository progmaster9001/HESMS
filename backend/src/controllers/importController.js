import { departmentScope } from '../services/common.js';
import * as imports from '../services/importService.js';

/** Excel imports (services/importService.js): check a file, import it, or download the blank template. */

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const sendTemplate = (res, name, buffer) => {
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buffer);
};

export const checkEmployees = async (req, res) =>
  res.json({ data: await imports.importEmployees(req.file, await departmentScope(req.user), { commit: false }) });
/** The sheet row numbers of updates the user unticked (a form field, JSON: [5, 9]). */
const skipRowsOf = (req) => {
  try {
    const rows = JSON.parse(req.body?.skipRows ?? '[]');
    return Array.isArray(rows) ? rows.filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
};

export const importEmployees = async (req, res) =>
  res.json({ data: await imports.importEmployees(req.file, await departmentScope(req.user), { commit: true, skipRows: skipRowsOf(req) }) });
export const employeeTemplate = async (_req, res) => sendTemplate(res, 'HHESMS employees import.xlsx', await imports.employeeTemplate());

export const checkDoctors = async (req, res) => res.json({ data: await imports.importDoctors(req.file, { commit: false }) });
export const importDoctors = async (req, res) => res.json({ data: await imports.importDoctors(req.file, { commit: true }) });
export const doctorTemplate = async (_req, res) => sendTemplate(res, 'HHESMS doctors import.xlsx', await imports.doctorTemplate());
