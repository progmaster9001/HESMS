import mongoose from 'mongoose';
import { SHIFT_GROUPS, SHIFT_PERIODS } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * One time range of a shift, 'HH:mm'. `id` is the client's key for editing the list.
 * `departmentIds`: the departments it's the time for (a main department covers its
 * sub-departments); none = every department.
 */
const rangeSchema = new Schema(
  {
    id: { type: String, required: true, maxlength: 60 },
    start: { type: String, required: true },
    end: { type: String, required: true },
    departmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
  },
  { _id: false }
);

/**
 * A code that can be put in a schedule cell (AM, PM, OFF, SL…). `groups` are the Total columns it
 * counts toward (none, one or several), `period` the time of day, `value` its workload weight (0 = no work, 1 = a day,
 * 1.5, 2 …). Which employees can be given it is set per employee (Employee.shiftCodeIds), and —
 * `departmentIds` — everyone in those departments can (a main department covers its
 * sub-departments; with all its times, unless they picked some). Shifts store the `code` string,
 * not this document's id.
 */
const shiftCodeSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    code: { type: String, required: true, trim: true, maxlength: 12 },
    background: { type: String, default: '#ffffff' },
    color: { type: String, default: '#000000' },
    groups: { type: [{ type: String, enum: SHIFT_GROUPS.filter(Boolean) }], default: [] },
    period: { type: String, enum: SHIFT_PERIODS, default: '' },
    isHoliday: { type: Boolean, default: false },
    consumesLeaveCredit: { type: Boolean, default: false },
    departmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
    value: { type: Number, min: 0, max: 10, default: 1 },
    ranges: { type: [rangeSchema], default: [] },
  },
  { timestamps: true }
);

shiftCodeSchema.index({ code: 1 }, { unique: true, collation: CASE_INSENSITIVE });
shiftCodeSchema.plugin(apiJson);

export const ShiftCode = mongoose.model('ShiftCode', shiftCodeSchema);
