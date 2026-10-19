import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/schedules/${encodeURIComponent(id)}`;

/** [{ id, departmentId, subDepartmentIds, year, month, period, name, employeeIds, signatoryIds, notes }] — optional filters: year, month, period, departmentId. */
export const getSchedules = (params = {}) => apiClient.get('/schedules', { params }).then(unwrap);
export const getSchedule = (id) => apiClient.get(path(id)).then(unwrap);

/**
 * Creates a schedule. `resetShiftsFor` lists employee ids whose existing shifts in that period
 * the server clears, so the new schedule genuinely starts blank.
 */
export const createSchedule = ({ departmentId, subDepartmentIds = [], year, month, period, name, employeeIds, signatoryIds, resetShiftsFor = [] }) =>
  apiClient.post('/schedules', { departmentId, subDepartmentIds, year, month, period, name, employeeIds, signatoryIds, resetShiftsFor }).then(unwrap);

/** Updates what can change after creation: { signatoryIds, notes } (both sent, as the full editable record). */
/**
 * A schedule's details: signatories and notes, plus — when given — its `name`, its roster (`employeeIds`; the
 * removed lose their shifts in the period) and `showPositions` (null = as Print Settings says).
 * `refreshSignatories`: the signatories were picked again (their Signatories dialog), so their
 * printed lines are worked out again from today's names and Print Settings.
 * `refreshEmployeeLines` (Admins only): every employee's row (ID, name, position) is taken again.
 */
export const updateSchedule = (id, { name, signatoryIds, notes, employeeIds, showPositions, refreshSignatories, refreshEmployeeLines }) =>
  apiClient.put(path(id), { name, signatoryIds, notes, employeeIds, showPositions, refreshSignatories, refreshEmployeeLines }).then(unwrap);

/** Replaces every shift of the schedule's roster within its period: shifts = [{ employeeId, date, code }]. */
export const saveScheduleShifts = (id, shifts) => apiClient.put(`${path(id)}/shifts`, { shifts }).then(unwrap);

/** Its version history, newest first: [{ id, number, at, by: { id, name }, action: 'created' | 'saved', changes: [text] }]. */
export const getScheduleVersions = (id) => apiClient.get(`${path(id)}/versions`).then(unwrap);

/** One version, with `snapshot`: { name, employeeIds, signatoryIds, notes, shifts: [{ employeeId, date, code }] }. */
export const getScheduleVersion = (id, versionId) => apiClient.get(`${path(id)}/versions/${encodeURIComponent(versionId)}`).then(unwrap);

/** Deletes the schedule and clears its roster's shifts within its period. */
export const deleteSchedule = (id) => apiClient.delete(path(id));
