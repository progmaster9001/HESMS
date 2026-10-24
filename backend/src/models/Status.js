import mongoose from 'mongoose';
import { STATUS_COLORS } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

/**
 * An employment status (Active, Resigned, …). `includedInScheduling` — whether holders can be put
 * on schedules; `assignablePositionDepartment` — whether holders need a department and position (off:
 * they may still have one, it's just optional); `endsEmployment` — whether it ends their employment
 * (Resigned, say): the Employees list shows them as Ended, their length of service counted to the
 * date the status took effect.
 */
const statusSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    color: { type: String, enum: STATUS_COLORS, default: 'gray' },
    includedInScheduling: { type: Boolean, default: true },
    assignablePositionDepartment: { type: Boolean, default: true },
    endsEmployment: { type: Boolean, default: false },
  },
  { timestamps: true }
);

statusSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
statusSchema.plugin(apiJson);

export const Status = mongoose.model('Status', statusSchema);
