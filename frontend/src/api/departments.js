import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/departments/${encodeURIComponent(id)}`;

/** Departments, each main one immediately followed by its sub-departments: [{ id, name, parentId }]. */
export const getDepartments = () => apiClient.get('/departments').then(unwrap);
export const createDepartment = ({ name, parentId }) => apiClient.post('/departments', { name, parentId }).then(unwrap);
export const updateDepartment = (id, { name, parentId }) => apiClient.put(path(id), { name, parentId }).then(unwrap);
/** Rejected (CONFLICT) while the department still has employees or sub-departments. */
export const deleteDepartment = (id) => apiClient.delete(path(id));
