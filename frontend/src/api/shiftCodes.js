import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/shift-codes/${encodeURIComponent(id)}`;

/** [{ id, name, code, background, color, group, period, isHoliday, consumesLeaveCredit, allEmployees, value, ranges, departments }] */
export const getShiftCodes = () => apiClient.get('/shift-codes').then(unwrap);
export const createShiftCode = (shiftCode) => apiClient.post('/shift-codes', shiftCode).then(unwrap);
export const updateShiftCode = (id, shiftCode) => apiClient.put(path(id), shiftCode).then(unwrap);
export const deleteShiftCode = (id) => apiClient.delete(path(id));
