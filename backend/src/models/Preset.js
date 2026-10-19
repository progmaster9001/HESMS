import mongoose from 'mongoose';
import { apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/** A saved, reusable roster that Create Schedule can start from. Not tied to any period. */
const presetSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    // Several sub-departments of `departmentId` (a main department) rather than all of it: only their
    // staff. Empty: `departmentId` as it is (a main department with all its sub-departments).
    subDepartmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
    employeeIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
    // In order: employees (ObjectIds) and blank-name signatories ("position:<name>" strings — see
    // lib/domain.js BLANK_SIGNATORY_PREFIX).
    signatoryIds: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true }
);

presetSchema.index({ departmentId: 1 });
presetSchema.index({ subDepartmentIds: 1 });
presetSchema.plugin(apiJson, { blankRefs: ['departmentId'] });

export const Preset = mongoose.model('Preset', presetSchema);
