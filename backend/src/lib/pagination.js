import { badRequest } from './httpErrors.js';

/**
 * The pagination contract (frontend/src/api/pagination.js mirrors it):
 *   request  ?page=1&limit=20
 *   response { data, pagination: { page, limit, total, totalPages, hasNextPage, hasPreviousPage } }
 */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

const positiveInt = (raw) => (/^\d+$/.test(String(raw)) ? Number(raw) : NaN);

/** Validates ?page and ?limit: integers ≥ 1 (400 otherwise); limit above MAX_PAGE_SIZE is clamped. */
export function parsePagination(query) {
  const fields = {};
  let page = 1;
  let limit = DEFAULT_PAGE_SIZE;

  if (query.page !== undefined) {
    page = positiveInt(query.page);
    if (!(page >= 1)) fields.page = 'page must be a whole number of 1 or more.';
  }
  if (query.limit !== undefined) {
    limit = positiveInt(query.limit);
    if (!(limit >= 1)) fields.limit = 'limit must be a whole number of 1 or more.';
  }
  if (Object.keys(fields).length > 0) throw badRequest('Invalid pagination parameters.', fields);

  limit = Math.min(limit, MAX_PAGE_SIZE);
  return { page, limit, skip: (page - 1) * limit };
}

export function buildPagination({ page, limit, total }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 };
}
