import { API_BASE_URL } from './config';
import { ApiError, ERROR_CODES, toApiError } from './errors';

/**
 * The single transport every API module goes through. Callers only ever see:
 *   - the parsed JSON response body on success (e.g. `{ data }` or `{ data, pagination }`), or
 *   - a thrown ApiError (see errors.js) on any failure — HTTP errors and network failures alike.
 *
 * Requests carry the session cookie (`credentials: 'include'`); the backend's CORS settings
 * allow it for the configured frontend origin (CLIENT_URL).
 */

/**
 * Identifies this browser tab to the API (X-Client-Id). The server tags its live-update notices
 * with the writer's id, so a tab can skip refetching data it just changed itself.
 */
export const CLIENT_ID =
  globalThis.crypto?.randomUUID?.() ?? `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** `{ page: 1, search: '', ids: ['a', 'b'] }` → `?page=1&ids=a%2Cb` (empty values are dropped). */
export function buildQueryString(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    query.set(key, Array.isArray(value) ? value.join(',') : String(value));
  });
  const text = query.toString();
  return text ? `?${text}` : '';
}

async function send(method, path, { params, body, signal, asBlob = false } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}${buildQueryString(params)}`, {
      method,
      signal,
      credentials: 'include', // the session cookie
      headers: {
        Accept: 'application/json',
        'X-Client-Id': CLIENT_ID,
        // FormData sets its own multipart Content-Type (with the boundary).
        ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({
      code: ERROR_CODES.NETWORK_ERROR,
      message: 'Unable to reach the server. Check your connection and try again.',
    });
  }

  // A file download: the raw body, as a Blob carrying the response's Content-Type.
  if (asBlob && response.ok) return response.blob();

  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // A non-JSON error page (proxy, crash) still becomes a normal ApiError below.
  }
  if (!response.ok) throw toApiError(response.status, parsed);
  return parsed;
}

export const request = (method, path, options) => send(method, path, options);

export const apiClient = {
  get: (path, options) => send('GET', path, options),
  post: (path, body, options) => send('POST', path, { ...options, body }),
  put: (path, body, options) => send('PUT', path, { ...options, body }),
  delete: (path, options) => send('DELETE', path, options),
  /** GET a file's bytes as a Blob (errors still arrive as ApiErrors). */
  getBlob: (path, options) => send('GET', path, { ...options, asBlob: true }),
  /** multipart/form-data upload of one file under `field`. */
  upload: (path, file, field = 'file', options) => {
    const form = new FormData();
    form.append(field, file, file.name);
    return send('POST', path, { ...options, body: form });
  },
};
