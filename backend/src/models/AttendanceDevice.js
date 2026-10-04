import mongoose from 'mongoose';
import { apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * An attendance device (ZKTeco and compatible, using the ADMS "push" protocol) that has contacted
 * the API. A device appears here on its first contact, but its punches are only accepted once
 * someone allows it on Employee Management › Configuration — the device endpoints can't sign in,
 * so this list is what keeps anything else on the network from posting punches.
 *
 * `attlogStamp` is the device's own bookmark of the last punches it delivered, handed back to it
 * so it doesn't resend everything after a restart.
 */
const attendanceDeviceSchema = new Schema(
  {
    serialNumber: { type: String, required: true, unique: true, maxlength: 64 },
    allowed: { type: Boolean, default: false },
    attlogStamp: { type: String, default: '' },
    lastSeenAt: { type: Date, default: null },
    lastAddress: { type: String, default: '' },
  },
  { timestamps: true }
);

attendanceDeviceSchema.plugin(apiJson);

export const AttendanceDevice = mongoose.model('AttendanceDevice', attendanceDeviceSchema);
