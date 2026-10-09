import mongoose from 'mongoose';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * An app account (someone who signs in) — distinct from an Employee. `role` holds the role's
 * name (the frontend contract); renames cascade. `scope.limited` restricts the user to
 * `scope.departmentIds` (and their sub-departments). The password is stored only as a bcrypt
 * hash and never serialised. A user with `active: false` (deactivated on the Users page) can't sign
 * in, and any session they still have ends on its next request. `canUnlockPastSchedules` lets a non-Admin change schedules of past
 * months (Admins always can); it's off by default. `canFixAttendance` lets a non-Admin record a shift's
 * missing clock-in or clock-out by hand, with a reason (Admins always can); off by default.
 */
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },
    username: { type: String, required: true, trim: true, maxlength: 60 },
    passwordHash: { type: String, required: true },
    role: { type: String, required: true, maxlength: 60 },
    scope: {
      limited: { type: Boolean, default: false },
      departmentIds: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
    },
    canUnlockPastSchedules: { type: Boolean, default: false },
    canFixAttendance: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.index({ username: 1 }, { unique: true, collation: CASE_INSENSITIVE });
// Email is optional; only non-empty ones must be unique.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $gt: '' } } });
userSchema.index({ role: 1 });
userSchema.plugin(apiJson, { hidden: ['passwordHash'] });

export const User = mongoose.model('User', userSchema);
