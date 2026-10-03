import { apiClient } from './client';

const unwrap = (body) => body.data;

/** Signs in; resolves with the user, or rejects with an UNAUTHORIZED ApiError. */
export const login = (username, password) => apiClient.post('/auth/login', { username, password }).then(unwrap);
export const logout = () => apiClient.post('/auth/logout');
/** The signed-in user, or an UNAUTHORIZED ApiError when there's no session. */
export const getCurrentUser = () => apiClient.get('/auth/me').then(unwrap);
