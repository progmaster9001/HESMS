/**
 * The one error type every API call rejects with — whether it came from an HTTP error response
 * or the network itself. Mirrors the error contract in docs/API_CONTRACT.md:
 *
 *   { error: { code: 'VALIDATION_ERROR', message: 'Unable to save employee', fields: { idNo: '...' } } }
 */
export const ERROR_CODES = {
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR', // client-side only: the server couldn't be reached
};

const CODE_BY_STATUS = {
  400: ERROR_CODES.BAD_REQUEST,
  401: ERROR_CODES.UNAUTHORIZED,
  403: ERROR_CODES.FORBIDDEN,
  404: ERROR_CODES.NOT_FOUND,
  409: ERROR_CODES.CONFLICT,
  422: ERROR_CODES.VALIDATION_ERROR,
  429: ERROR_CODES.TOO_MANY_REQUESTS,
};

export class ApiError extends Error {
  constructor({ status = 0, code = ERROR_CODES.INTERNAL_ERROR, message = 'Something went wrong.', fields = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** Builds an ApiError from an HTTP status and the (possibly empty or non-contract) response body. */
export function toApiError(status, body) {
  const error = body && typeof body === 'object' ? body.error : null;
  return new ApiError({
    status,
    code: error?.code ?? CODE_BY_STATUS[status] ?? ERROR_CODES.INTERNAL_ERROR,
    message: error?.message ?? `Request failed (${status}).`,
    fields: error?.fields ?? null,
  });
}

export const isApiError = (error) => error instanceof ApiError;
