import { ERROR_CODES, isApiError } from '../api/errors';

/**
 * Turning an ApiError (see api/errors.js) into something a form or page can show. Forms keep
 * their own instant client-side checks for feedback while typing; these helpers are for whatever
 * the server rejects anyway (a duplicate that appeared since the page loaded, a rule only the
 * server knows, a network failure).
 */

/** A sentence to show for any error. */
export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return '';
  if (isApiError(error)) return error.message || fallback;
  return fallback;
}

/** `{ field: message }` from a VALIDATION_ERROR, or {} for anything else. */
export function getFieldErrors(error) {
  return isApiError(error) && error.code === ERROR_CODES.VALIDATION_ERROR && error.fields ? error.fields : {};
}

/**
 * For a form with ONE main input (a name, say): the server's message for `field` if it sent one,
 * otherwise any other field message, otherwise the general message.
 */
export function getSingleFieldError(error, field) {
  const fields = getFieldErrors(error);
  return fields[field] ?? Object.values(fields)[0] ?? getErrorMessage(error);
}
