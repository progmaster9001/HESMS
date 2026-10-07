import mongoose from 'mongoose';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

/**
 * A named pay tier (e.g. "Minimum Salary") that positions are assigned to: its monthly amount, and a
 * fixed daily rate (entered as is, not worked out from the monthly amount; 0 = not set).
 */
const salaryClassificationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    amount: { type: Number, required: true, min: 0 },
    dailyRate: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

salaryClassificationSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
salaryClassificationSchema.plugin(apiJson);

export const SalaryClassification = mongoose.model('SalaryClassification', salaryClassificationSchema);
