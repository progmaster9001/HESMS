/**
 * Minimal levelled logger (stdout/stderr, one line per entry). Never pass it passwords, tokens,
 * connection strings or request bodies — callers log ids, paths and status codes only.
 */
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const threshold = LEVELS[process.env.LOG_LEVEL] ?? (process.env.NODE_ENV === 'test' ? LEVELS.error : LEVELS.info);

function write(level, message, meta) {
  if (LEVELS[level] > threshold) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}`;
  const suffix = meta === undefined ? '' : ` ${meta instanceof Error ? meta.stack : JSON.stringify(meta)}`;
  (level === 'error' || level === 'warn' ? console.error : console.log)(line + suffix);
}

export const logger = {
  error: (message, meta) => write('error', message, meta),
  warn: (message, meta) => write('warn', message, meta),
  info: (message, meta) => write('info', message, meta),
  debug: (message, meta) => write('debug', message, meta),
};

/** A connection string with any credentials removed — safe to log. */
export const redactUri = (uri = '') => uri.replace(/\/\/[^@/]+@/, '//***@');
