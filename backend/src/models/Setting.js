import mongoose from 'mongoose';

/**
 * Organisation-wide settings, one document per kind: _id 'policy' | 'branding' | 'print'.
 * These are the same for every client (never per user or per browser).
 */
const settingSchema = new mongoose.Schema(
  {
    _id: { type: String, enum: ['policy', 'branding', 'print'] },
    value: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true, minimize: false }
);

export const Setting = mongoose.model('Setting', settingSchema);
