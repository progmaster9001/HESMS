import mongoose from 'mongoose';
import { logger, redactUri } from '../lib/logger.js';

// Unknown fields in a filter are dropped, never passed to MongoDB. (Operator injection is handled
// at the edges instead: validators and query parsers coerce every input to a primitive, so a
// `{ "$gt": "" }` from a client can't reach a filter.)
mongoose.set('strictQuery', true);

/**
 * Connects to MongoDB and builds indexes. Fails fast (rejects) if the server can't be reached
 * within `timeoutMs`, so the process can exit with a clear message instead of hanging.
 */
let closing = false;

export async function connectDatabase(uri, { timeoutMs = 10_000 } = {}) {
  closing = false;
  mongoose.connection.on('disconnected', () => !closing && logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (error) => logger.error(`MongoDB error: ${error.message}`));

  await mongoose.connect(uri, { serverSelectionTimeoutMS: timeoutMs });
  await mongoose.syncIndexes();
  logger.info(`MongoDB connected (${redactUri(uri)})`);
  return mongoose.connection;
}

export async function disconnectDatabase() {
  closing = true;
  await mongoose.disconnect();
}

/** 'connected' | 'connecting' | 'disconnected' | 'disconnecting' — for the health check. */
export function databaseState() {
  return ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] ?? 'unknown';
}
