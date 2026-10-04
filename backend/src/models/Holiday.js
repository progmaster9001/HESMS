import mongoose from 'mongoose';
import { HOLIDAY_TYPES } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

/**
 * A holiday, managed on the Holidays page and shown on Home's holiday calendar: a name, a calendar
 * date ('YYYY-MM-DD') and its kind (regular, special non-working, special working).
 *
 *   repeatsYearly  true (the usual): it falls on the same month and day every year, and `date`'s
 *                  year is only when it was entered. false: that one date only — for holidays whose
 *                  date moves (Holy Week, National Heroes Day), entered for each year.
 *   active         false hides it everywhere it's shown (Home) without deleting it; the Holidays
 *                  page still lists it, greyed out, so it can be switched back on.
 *
 * The same name can't be entered twice for one date (or, repeating yearly, one month and day).
 */
const holidaySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    type: { type: String, enum: HOLIDAY_TYPES, required: true },
    repeatsYearly: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

holidaySchema.index({ date: 1, name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
holidaySchema.plugin(apiJson);

export const Holiday = mongoose.model('Holiday', holidaySchema);
