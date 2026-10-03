import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { logger } from '../lib/logger.js';

/**
 * Limits on FAILED sign-in attempts (successful ones don't count), in three layers:
 *
 *   per address + account   5 per 15 min   — someone guessing one account's password
 *   per account             20 per hour    — the same, spread over many addresses
 *   per address             30 per 15 min  — one address trying many accounts
 *
 * The per-account limit is deliberately looser than the address+account one, so a stranger can't
 * lock a real user out as easily as they could guess at them. Over a limit: 429 with the standard
 * error body and RateLimit / Retry-After headers.
 *
 * Counters live in memory, per API process (they reset on restart). If the API ever runs as
 * several processes behind a load balancer, give these limiters a shared store (e.g. MongoDB or
 * Redis) and set TRUST_PROXY so client addresses are real.
 */

const MINUTE = 60 * 1000;

const accountOf = (req) => (typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 100) : '');
const addressOf = (req) => ipKeyGenerator(req.ip ?? '');

function limiter({ limit, windowMs, key, label }) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator: key,
    skipSuccessfulRequests: true, // only failed sign-ins count
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      const minutes = Math.ceil(windowMs / MINUTE);
      logger.warn(`Sign-in rate limit (${label}) reached for address ${req.ip}${accountOf(req) ? `, account "${accountOf(req)}"` : ''}`);
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: `Too many failed sign-in attempts. Please wait up to ${minutes} minutes and try again.`,
        },
      });
    },
  });
}

export function createLoginLimiters() {
  return [
    limiter({ label: 'address+account', limit: 5, windowMs: 15 * MINUTE, key: (req) => `${addressOf(req)}|${accountOf(req)}` }),
    limiter({ label: 'account', limit: 20, windowMs: 60 * MINUTE, key: (req) => `account|${accountOf(req)}` }),
    limiter({ label: 'address', limit: 30, windowMs: 15 * MINUTE, key: addressOf }),
  ];
}
