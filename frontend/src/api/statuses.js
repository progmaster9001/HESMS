import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/statuses/${encodeURIComponent(id)}`;

/** [{ id, name, color, includedInScheduling, assignablePositionDepartment }] */
export const getStatuses = () => apiClient.get('/statuses').then(unwrap);
export const createStatus = (status) => apiClient.post('/statuses', status).then(unwrap);
/** Renaming a status also renames it on every employee who holds it (server-side). */
export const updateStatus = (id, status) => apiClient.put(path(id), status).then(unwrap);
/** Rejected (CONFLICT) for the protected Active/Resigned statuses, or while any employee holds it. */
export const deleteStatus = (id) => apiClient.delete(path(id));
