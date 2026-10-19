import { Router } from 'express';
import multer from 'multer';
import { databaseState } from '../config/database.js';
import * as accounts from '../controllers/accountController.js';
import * as attendance from '../controllers/attendanceController.js';
import * as auth from '../controllers/authController.js';
import * as doctors from '../controllers/doctorController.js';
import * as employees from '../controllers/employeeController.js';
import * as files from '../controllers/fileController.js';
import * as holidays from '../controllers/holidayController.js';
import * as imports from '../controllers/importController.js';
import * as org from '../controllers/organizationController.js';
import * as schedules from '../controllers/scheduleController.js';
import * as settings from '../controllers/settingsController.js';
import * as weather from '../controllers/weatherController.js';
import { requireAnyPermission, requireAuth, requirePermission as allow } from '../middleware/auth.js';
import { createLoginLimiters } from '../middleware/loginLimiter.js';
import { announces, streamChanges } from '../lib/changeFeed.js';
import { MAX_FILE_BYTES } from '../services/fileService.js';

/** The largest attendance database accepted for import (they grow by a few MB a year). */
const MAX_DATABASE_BYTES = 512 * 1024 * 1024;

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
 * shiftCodes, print, holidays, users, settings (frontend/src/Layout/navConfig.js).
 */
export function createApiRouter() {
  const api = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } });
  const databaseUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DATABASE_BYTES, files: 1 } });

  /* ---- public ---- */
  api.get('/health', (_req, res) => {
    const database = databaseState();
    res.status(database === 'connected' ? 200 : 503).json({ status: database === 'connected' ? 'ok' : 'degraded', database });
  });
  api.post('/auth/login', ...createLoginLimiters(), auth.login); // failed attempts are rate-limited
  api.post('/auth/logout', auth.logout);
  api.get('/auth/me', auth.me);
  api.get('/settings/branding', settings.getBranding); // the login page shows the logo/name (set by the setup)
  api.get('/settings/branding/logo', settings.getBrandingLogo);

  /* ---- everything below needs a session ---- */
  api.use(requireAuth);

  // Live updates: each write below `announces` which kinds of data it changed (see lib/changeFeed.js).
  api.get('/events', streamChanges);

  api.get('/employees', employees.listEmployees); // open: dashboard + schedules need the roster (limited fields without Employees view)
  // Excel import (importService): the template, a check that saves nothing, then the import itself.
  api.get('/employees/import-sheet/template', allow('employees', 'add'), imports.employeeTemplate);
  api.post('/employees/import-sheet/check', allow('employees', 'add'), upload.single('file'), imports.checkEmployees);
  api.post('/employees/import-sheet', allow('employees', 'add'), upload.single('file'), announces('employees', 'attendance'), imports.importEmployees);
  api.get('/employees/:id', allow('employees', 'view'), employees.getEmployee);
  api.get('/employees/:id/photo', employees.getEmployeePhoto); // avatars: visible wherever the name is (scope still applies)
  // Saving an employee can attach biometric punches that were waiting for their User ID.
  api.post('/employees', allow('employees', 'add'), announces('employees', 'attendance'), employees.createEmployee);
  api.put('/employees/:id', allow('employees', 'edit'), announces('employees', 'attendance'), employees.updateEmployee);
  api.delete('/employees/:id', allow('employees', 'delete'), announces('employees', 'shifts', 'schedules', 'presets', 'attendance'), employees.deleteEmployee);

  api.post('/files', requireAnyPermission(['employees', 'add'], ['employees', 'edit']), upload.single('file'), files.uploadFile);
  api.get('/files/:id', allow('employees', 'view'), files.downloadFile);

  api.get('/departments', org.listDepartments);
  api.post('/departments', allow('departments', 'add'), announces('departments'), org.createDepartment);
  api.put('/departments/:id', allow('departments', 'edit'), announces('departments'), org.updateDepartment);
  api.delete('/departments/:id', allow('departments', 'delete'), announces('departments', 'shiftCodes', 'presets', 'users', 'employees'), org.deleteDepartment);

  api.get('/positions', org.listPositions);
  api.post('/positions', allow('positions', 'add'), announces('positions'), org.createPosition);
  api.put('/positions/:id', allow('positions', 'edit'), announces('positions', 'employees'), org.updatePosition);
  api.delete('/positions/:id', allow('positions', 'delete'), announces('positions'), org.deletePosition);

  api.get('/salary-classifications', requireAnyPermission(['employees', 'view'], ['positions', 'view'], ['salaries', 'view']), org.listSalaryClassifications);
  api.post('/salary-classifications', allow('salaries', 'add'), announces('salaryClassifications'), org.createSalaryClassification);
  api.put('/salary-classifications/:id', allow('salaries', 'edit'), announces('salaryClassifications'), org.updateSalaryClassification);
  api.delete('/salary-classifications/:id', allow('salaries', 'delete'), announces('salaryClassifications'), org.deleteSalaryClassification);

  // Open to everyone signed in: Home's holiday calendar shows them.
  api.get('/holidays', holidays.listHolidays);
  api.post('/holidays', allow('holidays', 'add'), announces('holidays'), holidays.createHoliday);
  api.put('/holidays/:id', allow('holidays', 'edit'), announces('holidays'), holidays.updateHoliday);
  api.delete('/holidays/:id', allow('holidays', 'delete'), announces('holidays'), holidays.deleteHoliday);

  api.get('/statuses', org.listStatuses);
  api.post('/statuses', allow('status', 'add'), announces('statuses'), org.createStatus);
  api.put('/statuses/:id', allow('status', 'edit'), announces('statuses', 'employees'), org.updateStatus);
  api.delete('/statuses/:id', allow('status', 'delete'), announces('statuses'), org.deleteStatus);

  api.get('/shift-codes', org.listShiftCodes);
  api.post('/shift-codes', allow('shiftCodes', 'add'), announces('shiftCodes'), org.createShiftCode);
  api.put('/shift-codes/:id', allow('shiftCodes', 'edit'), announces('shiftCodes', 'employees'), org.updateShiftCode);
  api.delete('/shift-codes/:id', allow('shiftCodes', 'delete'), announces('shiftCodes', 'employees'), org.deleteShiftCode);

  api.get('/schedules', schedules.listSchedules);
  api.get('/schedules/:id', allow('schedule', 'view'), schedules.getSchedule);
  api.get('/schedules/:id/versions', allow('schedule', 'view'), schedules.listScheduleVersions);
  api.get('/schedules/:id/versions/:versionId', allow('schedule', 'view'), schedules.getScheduleVersion);
  api.post('/schedules', allow('schedule', 'add'), announces('schedules', 'shifts'), schedules.createSchedule);
  api.put('/schedules/:id', allow('schedule', 'edit'), announces('schedules', 'shifts'), schedules.updateSchedule); // the roster can change, clearing shifts
  api.put('/schedules/:id/shifts', allow('schedule', 'edit'), announces('shifts', 'schedules'), schedules.saveScheduleShifts); // updatedAt
  api.delete('/schedules/:id', allow('schedule', 'delete'), announces('schedules', 'shifts'), schedules.deleteSchedule);
  api.get('/shifts', schedules.listShifts);

  // Presets are managed with the Schedule page's Edit privilege (as in the UI).
  api.get('/presets', allow('schedule', 'view'), schedules.listPresets);
  api.post('/presets', allow('schedule', 'edit'), announces('presets'), schedules.createPreset);
  api.put('/presets/:id', allow('schedule', 'edit'), announces('presets'), schedules.updatePreset);
  api.delete('/presets/:id', allow('schedule', 'edit'), announces('presets'), schedules.deletePreset);

  api.get('/users', allow('users', 'view'), accounts.listUsers);
  api.post('/users', allow('users', 'add'), announces('users'), accounts.createUser);
  api.put('/users/:id', allow('users', 'edit'), announces('users'), accounts.updateUser);
  api.delete('/users/:id', allow('users', 'delete'), announces('users'), accounts.deleteUser);

  api.get('/roles', allow('users', 'view'), accounts.listRoles);
  api.post('/roles', allow('users', 'add'), announces('roles'), accounts.createRole);
  api.put('/roles/:name', allow('users', 'edit'), announces('roles', 'users', 'accessMatrix'), accounts.renameRole);
  api.delete('/roles/:name', allow('users', 'delete'), announces('roles', 'accessMatrix'), accounts.deleteRole);

  api.get('/access-matrix', accounts.getAccessMatrix); // own role's row only, unless the user manages Users
  api.put('/access-matrix', allow('users', 'edit'), announces('accessMatrix'), accounts.updateAccessMatrix);

  // Biometric punches (fingerprint, face, card) (received from devices at /iclock, see routes/deviceRoutes.js): personal
  // data, so only for roles that may view employees, within their departments.
  api.get('/attendance', allow('attendance', 'view'), attendance.listAttendance);
  api.get('/attendance/tracking', allow('attendance', 'view'), attendance.trackingSince);
  // Home › Duties today's clock-in / clock-out times: just those, for roles given that (not all punches).
  api.get('/attendance/clock-times', requireAnyPermission(['homeClockTimes', 'view'], ['attendance', 'view']), attendance.clockTimes);
  // A shift's missing punch recorded by hand: also needs "Can fix attendance" (Users page) unless Admin.
  api.post('/attendance/fixes', allow('attendance', 'view'), announces('attendance'), attendance.fixPunch);
  api.delete('/attendance/fixes/:punchId', allow('attendance', 'view'), announces('attendance'), attendance.undoFix);
  api.get('/attendance/unmatched', allow('settings', 'view'), attendance.listUnmatched);
  api.get('/attendance/recent', allow('settings', 'view'), attendance.listRecentPunches); // Biometric devices' log: the 20 latest
  api.get('/attendance/devices', allow('settings', 'view'), attendance.listDevices);
  api.put('/attendance/devices/:id', allow('settings', 'edit'), announces('attendanceDevices'), attendance.updateDevice);
  api.delete('/attendance/devices/:id', allow('settings', 'edit'), announces('attendanceDevices'), attendance.deleteDevice);
  api.post('/attendance/devices/:id/fetch', allow('settings', 'edit'), announces('attendanceDevices'), attendance.requestFetch);
  // The attendance software's database (att2000.mdb / att.accdb), read for punches the device no longer has.
  api.post('/attendance/import', allow('settings', 'edit'), databaseUpload.single('file'), announces('attendance'), attendance.importDatabase);

  // Doctors Directory: doctors (not employees) and their credentials, sent whole (see doctorService).
  api.get('/doctors', allow('doctors', 'view'), doctors.getDirectory);
  api.post('/doctors', allow('doctors', 'add'), announces('doctors'), doctors.createDoctor);
  api.put('/doctors/settings', allow('doctors', 'edit'), announces('doctors'), doctors.updateSettings);
  api.post('/doctors/import', allow('doctors', 'add'), announces('doctors'), doctors.importDoctors);
  api.get('/doctors/import-sheet/template', allow('doctors', 'add'), imports.doctorTemplate);
  api.post('/doctors/import-sheet/check', allow('doctors', 'add'), upload.single('file'), imports.checkDoctors);
  api.post('/doctors/import-sheet', allow('doctors', 'add'), upload.single('file'), announces('doctors'), imports.importDoctors);
  api.put('/doctors/:id', allow('doctors', 'edit'), announces('doctors'), doctors.updateDoctor);
  api.delete('/doctors/:id', allow('doctors', 'delete'), announces('doctors'), doctors.deleteDoctor);
  api.post('/doctors/:id/credentials', allow('doctors', 'edit'), announces('doctors'), doctors.createCredential);
  api.put('/doctor-credentials/:id', allow('doctors', 'edit'), announces('doctors'), doctors.updateCredential);
  api.delete('/doctor-credentials/:id', allow('doctors', 'edit'), announces('doctors'), doctors.deleteCredential);

  // Home's weather (Open-Meteo, through this server - weatherService.js) and where it's for.
  api.get('/weather', allow('homeWeather', 'view'), weather.getWeather);
  api.get('/weather/places', allow('settings', 'edit'), weather.searchPlaces);
  api.get('/settings/weather', allow('settings', 'view'), weather.getWeatherSettings);
  api.put('/settings/weather', allow('settings', 'edit'), announces('weather'), weather.updateWeatherSettings);

  api.get('/settings/policy', settings.getPolicy);
  api.put('/settings/policy', allow('employeesConfig', 'edit'), announces('policy'), settings.updatePolicy);
  api.get('/settings/print', requireAnyPermission(['print', 'view'], ['schedule', 'view']), settings.getPrint);
  api.put('/settings/print', allow('print', 'edit'), announces('print'), settings.updatePrint);

  return api;
}
