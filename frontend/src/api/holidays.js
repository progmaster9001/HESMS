import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/holidays/${encodeURIComponent(id)}`;

/** [{ id, name, date: 'YYYY-MM-DD', type: 'regular' | 'specialNonWorking' | 'specialWorking' }], by date. */
export const getHolidays = () => apiClient.get('/holidays').then(unwrap);
export const createHoliday = (holiday) => apiClient.post('/holidays', holiday).then(unwrap);
export const updateHoliday = (id, holiday) => apiClient.put(path(id), holiday).then(unwrap);
export const deleteHoliday = (id) => apiClient.delete(path(id));
