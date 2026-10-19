import mongoose from 'mongoose';
import { AUTHORITY_LEVELS, WEEKEND_DAYS } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * A job title. Belongs to one or more departments (`departmentIds`; each also offers it to its
 * sub-departments) and optionally one salary classification. `suffix` prints after the holder's name (e.g. "RN");
 * `requiresLicense` makes a PRC license mandatory for holders; `canSign` lets holders sign printed
 * schedules. `weekendDays` ('sat' / 'sun') and `weekendShiftCodeId`: when a schedule is made, holders
 * get that shift on those days (if it's one of their own shift codes), e.g. OFF every weekend.
 * `authorityLevel` — its designation level, highest first: 'head' (Head), 'unitHead' (Unit Head),
 * 'level2' (Level II, Elevated) or 'level1' (Level I, Baseline) — orders a new schedule's employees.
 */
const positionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    suffix: { type: String, trim: true, maxlength: 20, default: '' },
    requiresLicense: { type: Boolean, default: false },
    canSign: { type: Boolean, default: false },
    authorityLevel: { type: String, enum: AUTHORITY_LEVELS, default: 'level1' },
    weekendDays: { type: [{ type: String, enum: WEEKEND_DAYS }], default: [] },
    weekendShiftCodeId: { type: Schema.Types.ObjectId, ref: 'ShiftCode', default: null },
    departmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
    salaryClassificationId: { type: Schema.Types.ObjectId, ref: 'SalaryClassification', default: null },
  },
  { timestamps: true }
);

positionSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
positionSchema.index({ departmentIds: 1 });
positionSchema.index({ salaryClassificationId: 1 });
positionSchema.plugin(apiJson, { blankRefs: ['salaryClassificationId', 'weekendShiftCodeId'] });

export const Position = mongoose.model('Position', positionSchema);
