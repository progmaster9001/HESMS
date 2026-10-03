import mongoose from 'mongoose';
import multer from 'multer';
import { HttpError, notFound } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';

/** Unknown /api route → the same 404 shape as everything else. */
export function notFoundHandler(req, _res, next) {
  next(notFound(`Route ${req.method} ${req.baseUrl}${req.path}`));
}

const send = (res, status, code, message, fields) =>
  res.status(status).json({ error: { code, message, ...(fields && Object.keys(fields).length > 0 && { fields }) } });

/** Which request field a duplicate-key error is about, from the index's key pattern. */
const duplicateField = (error) => {
  const keys = Object.keys(error.keyPattern ?? error.keyValue ?? {});
  return keys.includes('name') ? 'name' : (keys[0] ?? 'value');
};

/**
 * The one place errors become responses: { error: { code, message, fields? } }. Expected errors
 * (HttpError, validation, malformed JSON, oversized bodies, duplicate keys that slipped past a
 * pre-check) map to their status; anything else is logged with its stack and answered with a
 * generic 500 — MongoDB internals, stack traces and configuration never reach the client.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, _next) {
  if (res.headersSent) return res.end();

  if (error instanceof HttpError) return send(res, error.status, error.code, error.message, error.fields);

  // express.json(): bad JSON / body too large
  if (error.type === 'entity.parse.failed') return send(res, 400, 'BAD_REQUEST', 'The request body is not valid JSON.');
  if (error.type === 'entity.too.large') return send(res, 413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return send(res, 413, 'PAYLOAD_TOO_LARGE', 'That file is too large.');
    return send(res, 400, 'BAD_REQUEST', 'Invalid file upload.');
  }

  // A unique index caught a duplicate that the service's own check didn't (e.g. a race).
  if (error?.code === 11000) {
    return send(res, 422, 'VALIDATION_ERROR', 'That value is already in use.', { [duplicateField(error)]: 'Already in use.' });
  }

  // Schema-level validation — services validate first, so this is a safety net.
  if (error instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(Object.entries(error.errors).map(([path, e]) => [path, e.message]));
    return send(res, 422, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', fields);
  }
  if (error instanceof mongoose.Error.CastError) return send(res, 400, 'BAD_REQUEST', 'Invalid value in request.');

  logger.error(`Unhandled error on ${req.method} ${req.baseUrl}${req.path}`, error);
  return send(res, 500, 'INTERNAL_ERROR', 'Unexpected server error.');
}
