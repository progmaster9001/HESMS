import mongoose from 'mongoose';
import { validationError } from './httpErrors.js';

/**
 * Request-body validation helpers. A Checker collects one message per field (the first problem
 * found wins) and `done()` throws a single 422 VALIDATION_ERROR listing them all — the shape the
 * frontend maps straight onto its form inputs.
 *
 * Every reader coerces to a clean primitive and never passes a client object through as-is, so
 * operator injection (`{ "$gt": "" }`) can't reach a query: a non-string where text is expected is
 * a validation error, not a query fragment.
 *
 *   const check = new Checker();
 *   const name = check.string(body.name, 'name', { required: true, max: 100 });
 *   check.done('Unable to save department.');
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const isObjectId = (value) => typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value);
export const toObjectId = (value) => new mongoose.Types.ObjectId(value);

/** 'YYYY-MM-DD' that is a real calendar date. */
export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Today's calendar date in the server's local time, as 'YYYY-MM-DD'. */
export function todayKey(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Escapes a user-supplied string for use inside a RegExp (search boxes). */
export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class Checker {
  constructor() {
    this.fields = {};
  }

  get ok() {
    return Object.keys(this.fields).length === 0;
  }

  error(field, message) {
    if (!this.fields[field]) this.fields[field] = message;
  }

  /** Throws a 422 if anything failed. */
  done(message) {
    if (!this.ok) throw validationError(this.fields, message);
  }

  /** Trimmed text; '' when absent. */
  string(value, field, { required = false, max = 200, requiredMessage = 'This field is required.', trim = true } = {}) {
    if (value === undefined || value === null) value = '';
    if (typeof value !== 'string') {
      this.error(field, 'Must be text.');
      return '';
    }
    const result = trim ? value.trim() : value;
    if (required && !result) this.error(field, requiredMessage);
    else if (result.length > max) this.error(field, `Must be at most ${max} characters.`);
    return result;
  }

  boolean(value, field, fallback = false) {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'boolean') {
      this.error(field, 'Must be true or false.');
      return fallback;
    }
    return value;
  }

  number(value, field, { required = false, min = -Infinity, max = Infinity, integer = false, fallback = 0, message } = {}) {
    if (value === undefined || value === null || value === '') {
      if (required) this.error(field, message ?? 'Enter a number.');
      return fallback;
    }
    const n = typeof value === 'number' ? value : NaN;
    if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
      this.error(field, message ?? `Enter a ${integer ? 'whole ' : ''}number between ${min} and ${max}.`);
      return fallback;
    }
    return n;
  }

  oneOf(value, field, allowed, { fallback = allowed[0], message = 'Not an allowed value.' } = {}) {
    if (value === undefined || value === null) return fallback;
    if (!allowed.includes(value)) {
      this.error(field, message);
      return fallback;
    }
    return value;
  }

  /** 'YYYY-MM-DD' or ''. */
  date(value, field, { required = false, requiredMessage = 'Enter a date.', notFuture = false, futureMessage = "Can't be in the future." } = {}) {
    if (value === undefined || value === null || value === '') {
      if (required) this.error(field, requiredMessage);
      return '';
    }
    if (!isValidDate(value)) {
      this.error(field, 'Enter a valid date.');
      return '';
    }
    if (notFuture && value > todayKey()) this.error(field, futureMessage);
    return value;
  }

  time(value, field) {
    if (typeof value !== 'string' || !TIME_PATTERN.test(value)) {
      this.error(field, 'Enter a time as HH:mm.');
      return '';
    }
    return value;
  }

  color(value, field, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string' || !HEX_COLOR.test(value)) {
      this.error(field, 'Enter a colour like #a1b2c3.');
      return fallback;
    }
    return value.toLowerCase();
  }

  /** An ObjectId string, or null when empty and not required. */
  id(value, field, { required = false, requiredMessage = 'This field is required.' } = {}) {
    if (value === undefined || value === null || value === '') {
      if (required) this.error(field, requiredMessage);
      return null;
    }
    if (!isObjectId(value)) {
      this.error(field, 'Not a valid reference.');
      return null;
    }
    return value;
  }

  /** A de-duplicated array of ObjectId strings. */
  ids(value, field, { max = 1000 } = {}) {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.length > max || !value.every(isObjectId)) {
      this.error(field, 'Must be a list of valid references.');
      return [];
    }
    return [...new Set(value)];
  }

  array(value, field, { max = 500 } = {}) {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      this.error(field, 'Must be a list.');
      return [];
    }
    if (value.length > max) {
      this.error(field, `At most ${max} entries.`);
      return [];
    }
    return value;
  }

  /** A plain object (not an array, not null). */
  object(value, field) {
    if (value === undefined || value === null) return {};
    if (typeof value !== 'object' || Array.isArray(value)) {
      this.error(field, 'Must be an object.');
      return {};
    }
    return value;
  }
}
