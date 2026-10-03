import mongoose from 'mongoose';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * A job title. Belongs to one department (also offered to that department's sub-departments)
 * and optionally one salary classification. `suffix` prints after the holder's name (e.g. "RN");
 * `requiresLicense` makes a PRC license mandatory for holders; `canSign` lets holders sign printed
 * schedules.
 */
const positionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    suffix: { type: String, trim: true, maxlength: 20, default: '' },
    requiresLicense: { type: Boolean, default: false },
    canSign: { type: Boolean, default: false },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    salaryClassificationId: { type: Schema.Types.ObjectId, ref: 'SalaryClassification', default: null },
  },
  { timestamps: true }
);

positionSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
positionSchema.index({ departmentId: 1 });
positionSchema.index({ salaryClassificationId: 1 });
positionSchema.plugin(apiJson, { blankRefs: ['departmentId', 'salaryClassificationId'] });

export const Position = mongoose.model('Position', positionSchema);
