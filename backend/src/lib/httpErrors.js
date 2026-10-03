/**
 * Every error the API returns on purpose. The central error handler turns these into the
 * contract's body: { error: { code, message, fields? } }.
 *
 * Codes stay generic (NOT_FOUND, not EMPLOYEE_NOT_FOUND): the frontend switches on them — e.g.
 * useEmployee() treats code NOT_FOUND as "deleted / never existed". The message names the resource.
 */
export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message = 'Bad request.', fields) => new HttpError(400, 'BAD_REQUEST', message, fields);
export const unauthorized = (message = 'Please sign in.') => new HttpError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = "You don't have permission to do that.") => new HttpError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Resource') => new HttpError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (message) => new HttpError(409, 'CONFLICT', message);
export const validationError = (fields, message = 'Please fix the highlighted fields.') =>
  new HttpError(422, 'VALIDATION_ERROR', message, fields);
