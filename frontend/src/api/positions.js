import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/positions/${encodeURIComponent(id)}`;

/** [{ id, name, suffix, requiresLicense, canSign, departmentIds, salaryClassificationId, weekendDays, weekendShiftCodeId }] */
export const getPositions = () => apiClient.get('/positions').then(unwrap);
export const createPosition = (position) => apiClient.post('/positions', position).then(unwrap);
/** Renaming a position also renames it on every employee who holds it (server-side). */
export const updatePosition = (id, position) => apiClient.put(path(id), position).then(unwrap);
/** Rejected (CONFLICT) while any employee holds it. */
export const deletePosition = (id) => apiClient.delete(path(id));
