import mongoose from 'mongoose';
import { CASE_INSENSITIVE } from '../lib/serialize.js';

/**
 * A role and its row of the access matrix: `privileges` is
 * { [pageKey]: { view, add, edit, delete } } (page keys from lib/domain.js PAGE_ACTIONS).
 * Admin is built in and always has every privilege, so its `privileges` are never consulted.
 * Only ever exposed through the roles/access-matrix endpoints, never directly.
 */
const roleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    privileges: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true, minimize: false }
);

roleSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });

export const Role = mongoose.model('Role', roleSchema);
