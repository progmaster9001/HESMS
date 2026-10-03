import { Router } from 'express';
import multer from 'multer';
import { databaseState } from '../config/database.js';
import * as accounts from '../controllers/accountController.js';
import * as auth from '../controllers/authController.js';
import * as employees from '../controllers/employeeController.js';
import * as files from '../controllers/fileController.js';
import * as org from '../controllers/organizationController.js';
import * as schedules from '../controllers/scheduleController.js';
import * as settings from '../controllers/settingsController.js';
import { requireAnyPermission, requireAuth, requirePermission as allow } from '../middleware/auth.js';
import { createLoginLimiters } from '../middleware/loginLimiter.js';
import { MAX_FILE_BYTES } from '../services/fileService.js';

/**
 * Every API route. WRITING requires the role's privilege on the matching access-matrix page
 * (Admin always passes). READING needs a session plus, where a resource belongs to one page, that
 * page's "view" privilege (e.g. one employee's full record, attachments, presets). Data the
 * always-open dashboard and several pages share — the reference lists, the roster, schedules,
 * shifts, policy — stays readable to every signed-in user, but the roster comes with limited
 * fields to roles without Employees "view", and the matrix only with the caller's own row.
 * Department-limited users additionally only see/change their departments' records (services).
 *
 * Page keys: employees, departments, positions, salaries, status, employeesConfig, schedule,
 * shiftCodes, print, users, settings (frontend/src/Layout/navConfig.js).
 */
export function createApiRouter() {
  const api = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });

  /* ---- public ---- */
  api.get('/health', (_req, res) => {
    const database = databaseState();
    res.status(database === 'connected' ? 200 : 503).json({ status: database === 'connected' ? 'ok' : 'degraded', database });
  });
  api.post('/auth/login', ...createLoginLimiters(), auth.login); // failed attempts are rate-limited
  api.post('/auth/logout', auth.logout);
  api.get('/auth/me', auth.me);
  api.get('/settings/branding', settings.getBranding); // the login page shows the logo/name

  /* ---- everything below needs a session ---- */
  api.use(requireAuth);

  api.get('/employees', employees.listEmployees); // open: dashboard + schedules need the roster (limited fields without Employees view)
  api.get('/employees/:id', allow('employees', 'view'), employees.getEmployee);
  api.post('/employees', allow('employees', 'add'), employees.createEmployee);
  api.put('/employees/:id', allow('employees', 'edit'), employees.updateEmployee);
  api.delete('/employees/:id', allow('employees', 'delete'), employees.deleteEmployee);

  api.post('/files', requireAnyPermission(['employees', 'add'], ['employees', 'edit']), upload.single('file'), files.uploadFile);
  api.get('/files/:id', allow('employees', 'view'), files.downloadFile);

  api.get('/departments', org.listDepartments);
  api.post('/departments', allow('departments', 'add'), org.createDepartment);
  api.put('/departments/:id', allow('departments', 'edit'), org.updateDepartment);
  api.delete('/departments/:id', allow('departments', 'delete'), org.deleteDepartment);

  api.get('/positions', org.listPositions);
  api.post('/positions', allow('positions', 'add'), org.createPosition);
  api.put('/positions/:id', allow('positions', 'edit'), org.updatePosition);
  api.delete('/positions/:id', allow('positions', 'delete'), org.deletePosition);

  api.get('/salary-classifications', requireAnyPermission(['employees', 'view'], ['positions', 'view'], ['salaries', 'view']), org.listSalaryClassifications);
  api.post('/salary-classifications', allow('salaries', 'add'), org.createSalaryClassification);
  api.put('/salary-classifications/:id', allow('salaries', 'edit'), org.updateSalaryClassification);
  api.delete('/salary-classifications/:id', allow('salaries', 'delete'), org.deleteSalaryClassification);

  api.get('/statuses', org.listStatuses);
  api.post('/statuses', allow('status', 'add'), org.createStatus);
  api.put('/statuses/:id', allow('status', 'edit'), org.updateStatus);
  api.delete('/statuses/:id', allow('status', 'delete'), org.deleteStatus);

  api.get('/shift-codes', org.listShiftCodes);
  api.post('/shift-codes', allow('shiftCodes', 'add'), org.createShiftCode);
  api.put('/shift-codes/:id', allow('shiftCodes', 'edit'), org.updateShiftCode);
  api.delete('/shift-codes/:id', allow('shiftCodes', 'delete'), org.deleteShiftCode);

  api.get('/schedules', schedules.listSchedules);
  api.get('/schedules/:id', allow('schedule', 'view'), schedules.getSchedule);
  api.post('/schedules', allow('schedule', 'add'), schedules.createSchedule);
  api.put('/schedules/:id/shifts', allow('schedule', 'edit'), schedules.saveScheduleShifts);
  api.delete('/schedules/:id', allow('schedule', 'delete'), schedules.deleteSchedule);
  api.get('/shifts', schedules.listShifts);

  // Presets are managed with the Schedule page's Edit privilege (as in the UI).
  api.get('/presets', allow('schedule', 'view'), schedules.listPresets);
  api.post('/presets', allow('schedule', 'edit'), schedules.createPreset);
  api.put('/presets/:id', allow('schedule', 'edit'), schedules.updatePreset);
  api.delete('/presets/:id', allow('schedule', 'edit'), schedules.deletePreset);

  api.get('/users', allow('users', 'view'), accounts.listUsers);
  api.post('/users', allow('users', 'add'), accounts.createUser);
  api.put('/users/:id', allow('users', 'edit'), accounts.updateUser);
  api.delete('/users/:id', allow('users', 'delete'), accounts.deleteUser);

  api.get('/roles', allow('users', 'view'), accounts.listRoles);
  api.post('/roles', allow('users', 'add'), accounts.createRole);
  api.put('/roles/:name', allow('users', 'edit'), accounts.renameRole);
  api.delete('/roles/:name', allow('users', 'delete'), accounts.deleteRole);

  api.get('/access-matrix', accounts.getAccessMatrix); // own role's row only, unless the user manages Users
  api.put('/access-matrix', allow('users', 'edit'), accounts.updateAccessMatrix);

  api.get('/settings/policy', settings.getPolicy);
  api.put('/settings/policy', allow('employeesConfig', 'edit'), settings.updatePolicy);
  api.put('/settings/branding', allow('settings', 'edit'), settings.updateBranding);
  api.get('/settings/print', requireAnyPermission(['print', 'view'], ['schedule', 'view']), settings.getPrint);
  api.put('/settings/print', allow('print', 'edit'), settings.updatePrint);

  return api;
}
