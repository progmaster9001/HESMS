import { apiClient } from './client';

const unwrap = (body) => body.data;
const path = (id) => `/salary-classifications/${encodeURIComponent(id)}`;

/** Named pay tiers positions are assigned to: [{ id, name, amount }] */
export const getSalaryClassifications = () => apiClient.get('/salary-classifications').then(unwrap);
export const createSalaryClassification = ({ name, amount }) =>
  apiClient.post('/salary-classifications', { name, amount }).then(unwrap);
export const updateSalaryClassification = (id, { name, amount }) => apiClient.put(path(id), { name, amount }).then(unwrap);
/** Rejected (CONFLICT) while any position uses it. */
export const deleteSalaryClassification = (id) => apiClient.delete(path(id));
