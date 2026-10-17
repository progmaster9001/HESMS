import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/presets/${encodeURIComponent(id)}`;

/** Saved, reusable rosters: [{ id, name, departmentId, subDepartmentIds, employeeIds, signatoryIds }] */
export const getPresets = () => apiClient.get('/presets').then(unwrap);
export const createPreset = (preset) => apiClient.post('/presets', preset).then(unwrap);
export const updatePreset = (id, preset) => apiClient.put(path(id), preset).then(unwrap);
export const deletePreset = (id) => apiClient.delete(path(id));
