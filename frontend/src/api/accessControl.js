import { apiClient } from './client';

const unwrap = (body) => body.data;
const rolePath = (name) => `/roles/${encodeURIComponent(name)}`;

/** Role names, Admin first: ['Admin', 'Human Resource', 'User'] */
export const getRoles = () => apiClient.get('/roles').then(unwrap);
export const createRole = (name) => apiClient.post('/roles', { name }).then(unwrap);
/** Renames the role everywhere it's referenced — users and the access matrix (server-side). */
export const renameRole = (from, to) => apiClient.put(rolePath(from), { name: to }).then(unwrap);
/** Rejected (CONFLICT) for Admin, or while any user holds the role. */
export const deleteRole = (name) => apiClient.delete(rolePath(name));

/** { [role]: { [pageKey]: { view, add, edit, delete } } } */
export const getAccessMatrix = () => apiClient.get('/access-matrix').then(unwrap);
export const updateAccessMatrix = (matrix) => apiClient.put('/access-matrix', { matrix }).then(unwrap);
