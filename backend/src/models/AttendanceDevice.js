import mongoose from 'mongoose';
import { apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * An attendance device (ZKTeco and compatible, using the ADMS "push" protocol) that has contacted
 * the API. A device appears here on its first contact, but its punches are only accepted once
 * someone connects it on Settings › Biometric devices (`allowed`) — the device endpoints
 * can't sign in, so this list is what keeps anything else on the network from posting punches.
 *
 *   connectedAt  when it was connected: its live scans from then on are received; its backlog from
 *                before isn't (Download data is for that). Connected is confirmed once it checks in
 *                after this (`lastSeenAt` ≥ `connectedAt`).
 *   name         what it's called here, given on Settings › Biometric devices ('' = none);
 *   reportedName the name the device gives itself (its Device Name, read when it connects).
 *                Shown as name, else reportedName, else the serial number (deviceLabel).
 *   attlogStamp  the device's own bookmark of the last punches it delivered, handed back to it so it
 *                doesn't resend everything after a restart.
 */
const attendanceDeviceSchema = new Schema(
  {
    serialNumber: { type: String, required: true, unique: true, maxlength: 64 },
    name: { type: String, trim: true, maxlength: 60, default: '' },
    reportedName: { type: String, trim: true, maxlength: 60, default: '' },
    allowed: { type: Boolean, default: false },
    connectedAt: { type: Date, default: null },
    attlogStamp: { type: String, default: '' },
    lastSeenAt: { type: Date, default: null },
    lastAddress: { type: String, default: '' },
    // Commands for the device, handed over when it next asks (GET /iclock/getrequest): Download
    // data's request for a date range (`kind` 'fetch', with a 'check' for older firmware), with what
    // has arrived for it (`received`, `added`: new here). 'info' asks for its Device Name.
    // 'catchUp' only on older records. The latest 20 kept.
    commands: {
      type: [
        new Schema(
          {
            cmdId: { type: Number, required: true },
            command: { type: String, required: true },
            kind: { type: String, enum: ['fetch', 'catchUp', 'check', 'info'], required: true },
            from: { type: String, default: '' }, // 'YYYY-MM-DD HH:mm:ss', the device's local time
            to: { type: String, default: '' },
            status: { type: String, enum: ['queued', 'sent', 'done', 'failed'], default: 'queued' },
            returnCode: { type: Number, default: null },
            received: { type: Number, default: 0 },
            added: { type: Number, default: 0 },
            queuedAt: { type: Date, default: Date.now },
            sentAt: { type: Date, default: null },
            doneAt: { type: Date, default: null },
            lastDataAt: { type: Date, default: null },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    nextCmdId: { type: Number, default: 1 },
  },
  { timestamps: true }
);

attendanceDeviceSchema.plugin(apiJson, { hidden: ['nextCmdId', 'lastCatchUpAt'] });

export const AttendanceDevice = mongoose.model('AttendanceDevice', attendanceDeviceSchema);
