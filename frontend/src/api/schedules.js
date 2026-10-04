import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/schedules/${encodeURIComponent(id)}`;

/** [{ id, departmentId, year, month, period, name, employeeIds, signatoryIds, notes }] — optional filters: year, month, period, departmentId. */
export const getSchedules = (params = {}) => apiClient.get('/schedules', { params }).then(unwrap);
export const getSchedule = (id) => apiClient.get(path(id)).then(unwrap);

/**
 * Creates a schedule. `resetShiftsFor` lists employee ids whose existing shifts in that period
 * the server clears, so the new schedule genuinely starts blank.
 */
export const createSchedule = ({ departmentId, year, month, period, name, employeeIds, signatoryIds, resetShiftsFor = [] }) =>
  apiClient.post('/schedules', { departmentId, year, month, period, name, employeeIds, signatoryIds, resetShiftsFor }).then(unwrap);

/** Updates what can change after creation: { signatoryIds, notes } (both sent, as the full editable record). */
export const updateSchedule = (id, { signatoryIds, notes }) => apiClient.put(path(id), { signatoryIds, notes }).then(unwrap);

/** Replaces every shift of the schedule's roster within its period: shifts = [{ employeeId, date, code }]. */
export const saveScheduleShifts = (id, shifts) => apiClient.put(`${path(id)}/shifts`, { shifts }).then(unwrap);

/** Deletes the schedule and clears its roster's shifts within its period. */
export const deleteSchedule = (id) => apiClient.delete(path(id));
