/**
 * The pagination contract shared by every paginated endpoint (see docs/API_CONTRACT.md).
 *
 * Request:  { page, limit, ...filters }
 * Response: { data: [...], pagination: { page, limit, total, totalPages, hasNextPage, hasPreviousPage } }
 */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Clamps page/limit to sane integers, the same way the server will. */
export function normalizePagination({ page, limit } = {}) {
  const safePage = Math.max(1, Math.floor(Number(page)) || 1);
  const safeLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(limit)) || DEFAULT_PAGE_SIZE));
  return { page: safePage, limit: safeLimit };
}

/** The `pagination` block for `total` matching records. */
export function buildPagination({ page, limit, total }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

/** What a paginated hook reports before its first response arrives. */
export const EMPTY_PAGE = { data: [], pagination: buildPagination({ page: 1, limit: DEFAULT_PAGE_SIZE, total: 0 }) };
