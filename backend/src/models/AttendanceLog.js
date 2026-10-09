import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * One fingerprint, face or card punch sent by an attendance device (see routes/deviceRoutes.js).
 * Stored as the device reported it — its serial number, the User ID (`pin`) and its local date and
 * time — plus how the app read it when it arrived:
 *
 *   employeeId   the employee whose ID number matches the User ID (null if nobody does)
 *   type         'in' | 'out'
 *   source       'schedule' when worked out from the employee's scheduled shift times and the
 *                Configuration windows, 'device' when the device's In/Out key was used instead
 *   shift…/range…  the scheduled shift and time range it was matched to (source 'schedule')
 *   lateMinutes / undertimeMinutes  past the Configuration grace periods; 0 otherwise
 *
 *   override     a shift's missing clock-in or clock-out recorded by hand (someone allowed to fix
 *                attendance, with a reason): a punch outside the Configuration windows taken as that
 *                shift's clock-in / clock-out, or — `source: 'manual'`, device 'manual' — a punch
 *                added for it. { shiftDate, type, reason, byId, byName, at, previousType }
 *
 * A device resends punches it isn't sure were received, so (device, User ID, time) is unique.
 * No fingerprints or photos are ever stored: only times.
 */
const attendanceLogSchema = new Schema(
  {
    deviceSerial: { type: String, required: true, maxlength: 64 },
    pin: { type: String, required: true, maxlength: 32 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    time: { type: String, required: true, match: /^\d{2}:\d{2}:\d{2}$/ },
    punchedAt: { type: Date, required: true },
    deviceStatus: { type: Number, default: 0 }, // the device's punch state: 0 check-in, 1 check-out, 2 break-out, 3 break-in, 4 OT-in, 5 OT-out
    verifyMode: { type: Number, default: 0 }, // how they identified themselves (fingerprint, card, face…), as the device numbers it
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    type: { type: String, enum: ['in', 'out'], required: true },
    source: { type: String, enum: ['schedule', 'device', 'manual'], required: true },
    shiftDate: { type: String, default: '' },
    shiftCode: { type: String, default: '' },
    rangeId: { type: String, default: '' },
    rangeStart: { type: String, default: '' },
    rangeEnd: { type: String, default: '' },
    lateMinutes: { type: Number, default: 0 },
    undertimeMinutes: { type: Number, default: 0 },
    // Arrived within minutes of being punched (not an old punch the device uploaded later): the
    // only ones announced on screen.
    live: { type: Boolean, default: false },
    override: {
      type: new Schema(
        {
          shiftDate: String,
          type: { type: String, enum: ['in', 'out'] },
          reason: String,
          byId: { type: Schema.Types.ObjectId, ref: 'User' },
          byName: String,
          at: Date,
          previousType: String,
        },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { timestamps: true }
);

attendanceLogSchema.index({ deviceSerial: 1, pin: 1, punchedAt: 1 }, { unique: true });
attendanceLogSchema.index({ employeeId: 1, punchedAt: -1 });
attendanceLogSchema.index({ punchedAt: -1 });

export const AttendanceLog = mongoose.model('AttendanceLog', attendanceLogSchema);
