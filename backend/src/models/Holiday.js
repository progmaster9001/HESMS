import mongoose from 'mongoose';
import { HOLIDAY_TYPES } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

/**
 * A holiday, managed on the Holidays page and shown on Home's holiday calendar: a name, a calendar
 * date ('YYYY-MM-DD') and its kind (regular, special non-working, special working). The same name
 * can't be entered twice for one date.
 */
const holidaySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    type: { type: String, enum: HOLIDAY_TYPES, required: true },
  },
  { timestamps: true }
);

holidaySchema.index({ date: 1, name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
holidaySchema.plugin(apiJson);

export const Holiday = mongoose.model('Holiday', holidaySchema);
