import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * All configuration comes from environment variables (see .env.example). A local `.env` file is
 * loaded if present (Node's built-in loader — no dotenv dependency); real environment variables
 * always win over it. Missing or invalid required values stop the process with a clear message.
 */
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (process.env.NODE_ENV !== 'test' && existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const isProduction = env.NODE_ENV === 'production';

const problems = [];
const required = (name) => {
  const value = env[name]?.trim();
  if (!value) problems.push(`${name} is required`);
  return value ?? '';
};

const port = Number(env.PORT || 5000);
if (!Number.isInteger(port) || port <= 0 || port > 65535) problems.push('PORT must be a valid port number');

const sessionSecret = required('SESSION_SECRET');
if (sessionSecret && sessionSecret.length < 32) problems.push('SESSION_SECRET must be at least 32 characters');
if (isProduction && /change-me/i.test(sessionSecret)) problems.push('SESSION_SECRET still has its example value');

export const config = {
  nodeEnv: env.NODE_ENV || 'development',
  isProduction,
  port,
  mongodbUri: required('MONGODB_URI'),
  /** Browser origins allowed to call the API with credentials (CORS). Comma-separated. */
  clientOrigins: required('CLIENT_URL')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  sessionSecret,
  /** Send the session cookie only over HTTPS. Defaults to on in production. */
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction,
  /** Number of reverse proxies in front of the API (for secure cookies / client IPs). 0 = none. */
  trustProxy: Number(env.TRUST_PROXY || 0),
  /**
   * Answer /api only to requests from this PC (the reverse proxy), not straight from the network —
   * where the API's port is open for the attendance devices (/iclock). Defaults to on behind a proxy:
   * there, a direct request could also claim any client address (X-Forwarded-For) and slip past the
   * sign-in limits, and would send passwords unencrypted.
   */
  apiLocalOnly: env.API_LOCAL_ONLY ? env.API_LOCAL_ONLY === 'true' : Number(env.TRUST_PROXY || 0) > 0,
};

export function assertConfig() {
  if (problems.length > 0) {
    throw new Error(`Invalid configuration — check backend/.env (see .env.example):\n  - ${problems.join('\n  - ')}`);
  }
}
