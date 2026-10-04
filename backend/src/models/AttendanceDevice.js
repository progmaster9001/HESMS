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
    // Commands for the device, handed over when it next asks (GET /iclock/getrequest) — asking it
    // to send its punches again: a date range (`kind` 'fetch', from Configuration) or everything
    // since the app's latest punch from it ('catchUp', whenever it reconnects). The latest 20 kept.
    commands: {
      type: [
        new Schema(
          {
            cmdId: { type: Number, required: true },
            command: { type: String, required: true },
            kind: { type: String, enum: ['fetch', 'catchUp', 'check'], required: true },
            from: { type: String, default: '' }, // 'YYYY-MM-DD HH:mm:ss', the device's local time
            to: { type: String, default: '' },
            status: { type: String, enum: ['queued', 'sent', 'done', 'failed'], default: 'queued' },
            returnCode: { type: Number, default: null },
            queuedAt: { type: Date, default: Date.now },
            sentAt: { type: Date, default: null },
            doneAt: { type: Date, default: null },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    nextCmdId: { type: Number, default: 1 },
    lastCatchUpAt: { type: Date, default: null },
  },
  { timestamps: true }
);

attendanceDeviceSchema.plugin(apiJson, { hidden: ['nextCmdId', 'lastCatchUpAt'] });

export const AttendanceDevice = mongoose.model('AttendanceDevice', attendanceDeviceSchema);
