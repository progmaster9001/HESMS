import { getAccessMatrix, getRoles } from '../api/accessControl';
import { getAttendanceDevices, getRecentPunches, getUnmatchedPunches } from '../api/attendance';
import { getCurrentUser } from '../api/auth';
import { getDepartments } from '../api/departments';
import { ERROR_CODES } from '../api/errors';
import { getAllEmployees } from '../api/employees';
import { getHolidays } from '../api/holidays';
import { getPositions } from '../api/positions';
import { getPresets } from '../api/presets';
import { getSalaryClassifications } from '../api/salaryClassifications';
import { getSchedules } from '../api/schedules';
import { getBrandingSettings, getPolicySettings, getPrintSettings } from '../api/settings';
import { getShiftCodes } from '../api/shiftCodes';
import { getShifts } from '../api/shifts';
import { getStatuses } from '../api/statuses';
import { getUsers } from '../api/users';
import { indexById, shiftEntriesToMap } from '../utils/transforms';
import { createResourceStore } from './resourceStore';

/**
 * Every shared server resource the app caches, in one place so mutations can say exactly which
 * others they affect (e.g. renaming a position also invalidates employees). Components never
 * import these — they use the hooks in this folder.
 *
 * Each store holds the UI-friendly shape (see utils/transforms.js), not necessarily the raw API
 * response.
 */

export const departmentsStore = createResourceStore(getDepartments);
export const positionsStore = createResourceStore(getPositions);
export const salaryClassificationsStore = createResourceStore(getSalaryClassifications);
export const statusesStore = createResourceStore(getStatuses);
export const shiftCodesStore = createResourceStore(getShiftCodes);
export const holidaysStore = createResourceStore(getHolidays);

/**
 * The whole roster, for features that genuinely span it (dashboard, schedule pickers, usage
 * counts). The Employees *list* never uses this — it pages through the API (useEmployees).
 * Its `revision` is also what tells paginated/single-employee queries to refetch.
 */
export const employeeDirectoryStore = createResourceStore(() => getAllEmployees());

/** { [employeeId]: { 'YYYY-MM-DD': code } } */
export const shiftsStore = createResourceStore(() => getShifts().then(shiftEntriesToMap));
/** { [scheduleId]: schedule } */
export const schedulesStore = createResourceStore(() => getSchedules().then(indexById));
/** { [presetId]: preset } */
export const presetsStore = createResourceStore(() => getPresets().then(indexById));

export const usersStore = createResourceStore(getUsers);
export const rolesStore = createResourceStore(getRoles);
export const accessMatrixStore = createResourceStore(getAccessMatrix);

export const policySettingsStore = createResourceStore(getPolicySettings);
/** { devices, server: { addresses, port } } — the biometric devices on Settings. */
export const attendanceDevicesStore = createResourceStore(getAttendanceDevices);
/** User IDs whose punches matched no employee (Configuration). */
export const unmatchedPunchesStore = createResourceStore(getUnmatchedPunches);
/** The latest punches from the devices (Settings › Biometric devices' log). */
export const recentPunchesStore = createResourceStore(getRecentPunches);
export const brandingSettingsStore = createResourceStore(getBrandingSettings);
export const printSettingsStore = createResourceStore(getPrintSettings);

/** The signed-in user, or null when nobody is (a 401 from /auth/me just means "signed out"). */
export const sessionStore = createResourceStore(() =>
  getCurrentUser().catch((error) => {
    if (error.code === ERROR_CODES.UNAUTHORIZED) return null;
    throw error;
  })
);

/** Awaits every refetch at once. */
export const invalidate = (...stores) => Promise.all(stores.map((store) => store.invalidate()));
