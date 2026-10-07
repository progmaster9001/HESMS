import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/salary-classifications/${encodeURIComponent(id)}`;

/** Named pay tiers positions are assigned to: [{ id, name, amount, dailyRate }] (dailyRate 0 = not set) */
export const getSalaryClassifications = () => apiClient.get('/salary-classifications').then(unwrap);
export const createSalaryClassification = ({ name, amount, dailyRate }) =>
  apiClient.post('/salary-classifications', { name, amount, dailyRate }).then(unwrap);
export const updateSalaryClassification = (id, { name, amount, dailyRate }) =>
  apiClient.put(path(id), { name, amount, dailyRate }).then(unwrap);
/** Rejected (CONFLICT) while any position uses it. */
export const deleteSalaryClassification = (id) => apiClient.delete(path(id));
