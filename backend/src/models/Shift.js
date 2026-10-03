import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * One assigned shift: an employee, a calendar date ('YYYY-MM-DD') and a shift code (the `code`
 * string, so history keeps the code it was recorded with). At most one per employee per day.
 * Written only through a schedule (PUT /schedules/:id/shifts).
 */
const shiftSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    code: { type: String, required: true, trim: true, maxlength: 12 },
  },
  { timestamps: true }
);

shiftSchema.index({ employeeId: 1, date: 1 }, { unique: true });
shiftSchema.index({ date: 1 });

shiftSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => ({ employeeId: String(ret.employeeId), date: ret.date, code: ret.code }),
});

export const Shift = mongoose.model('Shift', shiftSchema);
