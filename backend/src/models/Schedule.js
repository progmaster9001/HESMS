import mongoose from 'mongoose';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * A roster for one department and one half-month period: `month` is 0-based (0 = January),
 * `period` is 1 (days 1–15) or 2 (16–end). Several schedules can share a department/period, but
 * never an employee, and names are unique within a period (other periods may reuse a name).
 * The shift codes themselves live in the `shifts` collection, one document per employee per day.
 */
const scheduleSchema = new Schema(
  {
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    // Several sub-departments of `departmentId` (a main department) rather than all of it: only their
    // staff. Empty: `departmentId` as it is (a main department with all its sub-departments).
    subDepartmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    month: { type: Number, required: true, min: 0, max: 11 },
    period: { type: Number, required: true, enum: [1, 2] },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    employeeIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
    // In order: employees (ObjectIds) and blank-name signatories ("position:<name>" strings — see
    // lib/domain.js BLANK_SIGNATORY_PREFIX).
    signatoryIds: { type: [Schema.Types.Mixed], default: [] },
    // The signature lines as they print, kept from when the schedule was made (or its Signatories
    // were last saved): later changes to names, positions or Print Settings don't rewrite them.
    signatories: {
      type: [new Schema({ label: String, name: String, title: String }, { _id: false })],
      default: undefined,
    },
    // Each employee's row as it was when they were put on the schedule — ID number, name (as shown,
    // and as printed) and position — so later changes to them or Print Settings don't rewrite it.
    employeeLines: {
      type: [
        new Schema({ employeeId: String, idNo: String, name: String, printName: String, position: String }, { _id: false }),
      ],
      default: undefined,
    },
    // Optional; printed under the table (and the legend).
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    // Print each employee's position under their name: null = as Print Settings says (showPositions),
    // true / false = this schedule's own choice.
    showPositions: { type: Boolean, default: null },
    // Who made it (the user signed in at Create). Older schedules have none — listSchedules fills
    // it in from their version history.
    createdBy: {
      type: new Schema({ id: { type: Schema.Types.ObjectId, ref: 'User', default: null }, name: { type: String, default: '' } }, { _id: false }),
      default: undefined,
    },
  },
  { timestamps: true }
);

scheduleSchema.index({ year: 1, month: 1, period: 1, name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
scheduleSchema.index({ departmentId: 1 });
scheduleSchema.index({ subDepartmentIds: 1 });
scheduleSchema.index({ employeeIds: 1 });
// createdAt / updatedAt are printed on it (Print Settings' showDates); updatedAt follows every save.
scheduleSchema.plugin(apiJson, { blankRefs: ['departmentId'], timestamps: true });

export const Schedule = mongoose.model('Schedule', scheduleSchema);
