import mongoose from 'mongoose';
import { apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/** A saved, reusable roster that Create Schedule can start from. Not tied to any period. */
const presetSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    employeeIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
    signatoryIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
  },
  { timestamps: true }
);

presetSchema.index({ departmentId: 1 });
presetSchema.plugin(apiJson, { blankRefs: ['departmentId'] });

export const Preset = mongoose.model('Preset', presetSchema);
