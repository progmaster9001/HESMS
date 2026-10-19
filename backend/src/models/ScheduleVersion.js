import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * One saved state of a schedule (its version history): when, who, what changed from the version
 * before (`changes`, short lines such as "3 shifts changed"), and the schedule as it then stood
 * (`snapshot`: name, roster, signatories, notes and every shift of its roster in its period).
 * Recorded by scheduleService on every save; saves by the same person moments apart (the page's
 * Save sends the roster, then the shifts) make one version.
 */
const scheduleVersionSchema = new Schema(
  {
    scheduleId: { type: Schema.Types.ObjectId, ref: 'Schedule', required: true },
    number: { type: Number, required: true }, // 1, 2, 3… per schedule
    at: { type: Date, required: true },
    by: {
      id: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      name: { type: String, default: '' },
    },
    action: { type: String, enum: ['created', 'saved'], required: true },
    changes: { type: [String], default: [] },
    snapshot: {
      name: { type: String, default: '' },
      employeeIds: { type: [String], default: [] },
      signatoryIds: { type: [String], default: [] },
      notes: { type: String, default: '' },
      shifts: { type: [{ _id: false, employeeId: String, date: String, code: String }], default: [] },
    },
  },
  { versionKey: false }
);

scheduleVersionSchema.index({ scheduleId: 1, number: -1 });

scheduleVersionSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    const out = {
      id: String(ret._id),
      scheduleId: String(ret.scheduleId),
      number: ret.number,
      at: ret.at instanceof Date ? ret.at.toISOString() : ret.at,
      by: { id: ret.by?.id ? String(ret.by.id) : '', name: ret.by?.name ?? '' },
      action: ret.action,
      changes: ret.changes ?? [],
    };
    if (ret.snapshot) out.snapshot = ret.snapshot;
    return out;
  },
});

export const ScheduleVersion = mongoose.model('ScheduleVersion', scheduleVersionSchema);
