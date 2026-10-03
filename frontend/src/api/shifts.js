import { apiClient } from './client';

/**
 * Assigned shift codes as flat entries: [{ employeeId, date: 'YYYY-MM-DD', code }].
 * Optional filters: from, to (inclusive dates), employeeId. Writes go through a schedule (see
 * schedules.js's saveScheduleShifts) — a shift always belongs to one.
 */
export const getShifts = (params = {}) => apiClient.get('/shifts', { params }).then((body) => body.data);
