import mongoose from 'mongoose';
import { CASE_INSENSITIVE, apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;

/**
 * A department, or a sub-department of one (one level deep: `parentId` points at a main
 * department, null for a main one). `sortKey` keeps the list order the UI expects — main
 * departments in the order created, each followed by its sub-departments — and is reset when a
 * sub-department moves to another parent, so it lands at the end of its new group.
 */
const departmentSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    parentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    sortKey: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

departmentSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
departmentSchema.index({ parentId: 1 });
departmentSchema.plugin(apiJson, { blankRefs: ['parentId'], hidden: ['sortKey'] });

export const Department = mongoose.model('Department', departmentSchema);
