import mongoose from 'mongoose';
import { COMPLIANCE_DOC_KEYS, SEX_OPTIONS } from '../lib/domain.js';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/** A stored attachment (GridFS file) — what replaces a browser File once uploaded. */
const fileSchema = new Schema(
  {
    fileId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, maxlength: 255 },
    size: { type: Number, min: 0, required: true },
    type: { type: String, maxlength: 120, default: '' },
  },
  { _id: false }
);

// An employee's own pay, used instead of their position's salary classification (the Salary
// section of their form). `amount` is monthly, `dailyRate` is entered as is; 0 = not set.
const salaryOverrideSchema = new Schema(
  {
    amount: { type: Number, min: 0, default: 0 },
    dailyRate: { type: Number, min: 0, default: 0 },
    reason: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { _id: false }
);

// History entries are created by the client (each with its own string id), oldest first, and are
// owned by the employee — embedded rather than separate collections.
const statusHistorySchema = new Schema(
  // fromDate: when the status it changed FROM took effect, so undoing the change can restore it.
  { id: String, date: String, fromStatus: String, fromDate: String, toStatus: String, remarks: String, message: String },
  { _id: false }
);
const positionHistorySchema = new Schema(
  { id: String, date: String, fromPosition: String, toPosition: String, fromDepartment: String, toDepartment: String, remarks: String, message: String },
  { _id: false }
);
const licenseHistorySchema = new Schema(
  { id: String, date: String, fromValidUntil: String, toValidUntil: String, licenseNumber: String, remarks: String },
  { _id: false }
);
const leaveCreditEntrySchema = new Schema({ id: String, date: String, delta: Number, description: String }, { _id: false });
const otherAttachmentSchema = new Schema({ id: String, label: String, file: { type: fileSchema, default: null } }, { _id: false });

const complianceDocsSchema = new Schema(
  Object.fromEntries(COMPLIANCE_DOC_KEYS.map((key) => [key, { type: fileSchema, default: null }])),
  { _id: false }
);

/**
 * A member of hospital staff (who gets scheduled) — distinct from a User, who signs in.
 *
 * `position` and `status` hold the position's/status's NAME, not its id: that's the contract the
 * frontend was built on. Integrity is kept server-side instead — names are validated on save,
 * renames cascade, and a position/status can't be deleted while held (see docs/DESIGN.md).
 * Dates are calendar dates as 'YYYY-MM-DD' strings.
 */
const employeeSchema = new Schema(
  {
    idNo: { type: String, required: true, trim: true, maxlength: 40 },
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    middleName: { type: String, trim: true, maxlength: 80, default: '' },
    // Jr., Sr., I–V (NAME_SUFFIXES), after the last name; optional. Part of `name`.
    nameSuffix: { type: String, trim: true, maxlength: 10, default: '' },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    name: { type: String, trim: true, maxlength: 250, default: '' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    previousDepartmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    position: { type: String, trim: true, maxlength: 100, default: '' },
    sex: { type: String, enum: SEX_OPTIONS, default: '' },
    dateOfBirth: { type: String, default: '' },
    address: { type: String, trim: true, maxlength: 300, default: '' },
    // Free notes about the employee (their page's Remarks).
    remarks: { type: String, trim: true, maxlength: 2000, default: '' },
    // Optional contact details. The mobile number is stored as 11 digits, '09XXXXXXXXX'.
    email: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },
    mobileNumber: { type: String, trim: true, maxlength: 20, default: '' },
    dateHired: { type: String, default: '' },
    status: { type: String, trim: true, maxlength: 60, default: '' },
    statusDate: { type: String, default: '' },
    licenseNumber: { type: String, trim: true, maxlength: 60, default: '' },
    licenseValidUntil: { type: String, default: '' },
    leaveCredits: { type: Number, default: 0 },
    statusHistory: { type: [statusHistorySchema], default: [] },
    positionHistory: { type: [positionHistorySchema], default: [] },
    licenseHistory: { type: [licenseHistorySchema], default: [] },
    leaveCreditHistory: { type: [leaveCreditEntrySchema], default: [] },
    idPicture: { type: fileSchema, default: null },
    complianceDocs: { type: complianceDocsSchema, default: () => ({}) },
    otherAttachments: { type: [otherAttachmentSchema], default: [] },
    // Other departments whose schedules (and presets) this employee can also be put on — for
    // scheduling only; their department stays `departmentId`, which always counts too.
    scheduleDepartmentIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Department' }], default: [] },
    // The shift codes this employee can be given in a schedule (the Shifts button on their form)...
    shiftCodeIds: [{ type: Schema.Types.ObjectId, ref: 'ShiftCode' }],
    // ...and, for codes with time ranges, which of those ranges are theirs (one or several per code;
    // `rangeId` is the range's id within the shift code). Attendance is checked against these.
    shiftRanges: {
      type: [new Schema({ shiftCodeId: { type: Schema.Types.ObjectId, ref: 'ShiftCode' }, rangeId: String }, { _id: false })],
      default: undefined,
    },
    // Their own salary instead of their position's classification (see salaryOverrideSchema); null =
    // paid the classification's. Not part of the directory fields (employeeService.js): pay stays
    // with roles that may view employees.
    salaryOverride: { type: salaryOverrideSchema, default: null },
  },
  { timestamps: true }
);

employeeSchema.index({ idNo: 1 }, { unique: true, collation: CASE_INSENSITIVE });
employeeSchema.index({ departmentId: 1 });
employeeSchema.index({ scheduleDepartmentIds: 1 });
employeeSchema.index({ status: 1 });
employeeSchema.index({ position: 1 });
employeeSchema.index({ createdAt: 1, _id: 1 });
employeeSchema.plugin(apiJson, { blankRefs: ['departmentId', 'previousDepartmentId'] });

export const Employee = mongoose.model('Employee', employeeSchema);
