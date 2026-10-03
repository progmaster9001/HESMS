import mongoose from 'mongoose';
import { STATUS_COLORS } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

/**
 * An employment status (Active, Resigned, …). `includedInScheduling` — whether holders can be put
 * on schedules; `assignablePositionDepartment` — whether holders need a department and position.
 */
const statusSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    color: { type: String, enum: STATUS_COLORS, default: 'gray' },
    includedInScheduling: { type: Boolean, default: true },
    assignablePositionDepartment: { type: Boolean, default: true },
  },
  { timestamps: true }
);

statusSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
statusSchema.plugin(apiJson);

export const Status = mongoose.model('Status', statusSchema);
