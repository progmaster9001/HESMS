import { HOLIDAY_TYPES } from '../lib/domain.js';
import { badRequest } from '../lib/httpErrors.js';
import { Checker } from '../lib/validation.js';
import { Holiday } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

/**
 * Holidays (Holidays page; shown on Home). Readable by everyone signed in, since the always-open
 * Home page shows them; adding, editing and deleting follow the "holidays" page privileges.
 */

/** GET /holidays — oldest first; `?year=2026` limits it to one year. */
export function listHolidays(query = {}) {
  const filter = {};
  if (query.year !== undefined) {
    const year = Number(query.year);
    if (typeof query.year !== 'string' || !Number.isInteger(year) || year < 2000 || year > 2100) {
      throw badRequest('year must be a year from 2000 to 2100.', { year: 'Must be a year from 2000 to 2100.' });
    }
    filter.date = { $gte: `${year}-01-01`, $lte: `${year}-12-31` };
  }
  return Holiday.find(filter).sort({ date: 1, name: 1 });
}

async function validate(body, current) {
  const check = new Checker();
  const fields = {
    name: check.string(body.name, 'name', { max: 120, required: true, requiredMessage: 'Enter the holiday’s name.' }),
    date: check.date(body.date, 'date', { required: true, requiredMessage: 'Choose the date.' }),
    type: check.oneOf(body.type, 'type', HOLIDAY_TYPES, { fallback: '', message: 'Choose regular, special non-working or special working.' }),
  };
  if (body.type === undefined || body.type === null) check.error('type', 'Choose regular, special non-working or special working.');
  check.done('Unable to save holiday.');
  if (await isTaken(Holiday, 'name', fields.name, { excludeId: current?._id, extra: { date: fields.date } })) {
    check.error('name', 'This holiday is already on that date.');
  }
  check.done('Unable to save holiday.');
  return fields;
}

export async function createHoliday(body) {
  return Holiday.create(await validate(body, null));
}

export async function updateHoliday(id, body) {
  const holiday = await findByIdOr404(Holiday, id, 'Holiday');
  holiday.set(await validate(body, holiday));
  return holiday.save();
}

export async function deleteHoliday(id) {
  const holiday = await findByIdOr404(Holiday, id, 'Holiday');
  await holiday.deleteOne();
}
