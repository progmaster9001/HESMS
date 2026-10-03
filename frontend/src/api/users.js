import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/users/${encodeURIComponent(id)}`;

/** App accounts (never includes passwords): [{ id, name, email, username, role, scope: { limited, departmentIds } }] */
export const getUsers = () => apiClient.get('/users').then(unwrap);
export const createUser = (user) => apiClient.post('/users', user).then(unwrap);
/** A blank `password` keeps the current one. */
export const updateUser = (id, user) => apiClient.put(path(id), user).then(unwrap);
/** Rejected (CONFLICT) for the last Admin or the signed-in account. */
export const deleteUser = (id) => apiClient.delete(path(id));
