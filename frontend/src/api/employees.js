import { apiClient } from './client';
import { MAX_PAGE_SIZE } from './pagination';

const unwrap = (body) => body.data;
const path = (id) => `/employees/${encodeURIComponent(id)}`;

/**
 * One page of employees — the shape every paginated endpoint returns:
 *   getEmployees({ page: 1, limit: 20, search: 'Juan', department: 'nursing', status: 'Active' })
 *   → { data: Employee[], pagination: { page, limit, total, totalPages, hasNextPage, hasPreviousPage } }
 *
 * `departmentIds` (array) narrows to a department allow-list — the signed-in user's scope. The
 * backend must enforce scope from the session regardless (see docs/API_CONTRACT.md).
 */
export const getEmployees = (params = {}) => apiClient.get('/employees', { params });

/**
 * Every employee matching `params`, fetched page by page through the paginated endpoint. Only for
 * features that genuinely work across the whole roster today (dashboard stats, schedule pickers,
 * usage counts) — see the technical-debt notes in docs/ARCHITECTURE.md for the server-side
 * endpoints meant to replace this.
 */
export async function getAllEmployees(params = {}) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const { data, pagination } = await getEmployees({ ...params, page, limit: MAX_PAGE_SIZE });
    all.push(...data);
    if (!pagination.hasNextPage) return all;
  }
}

export const getEmployee = (id) => apiClient.get(path(id)).then(unwrap);
export const createEmployee = (employee) => apiClient.post('/employees', employee).then(unwrap);
export const updateEmployee = (id, employee) => apiClient.put(path(id), employee).then(unwrap);
/** Also removes the employee's shifts and takes them off every schedule/preset roster (server-side). */
export const deleteEmployee = (id) => apiClient.delete(path(id));
