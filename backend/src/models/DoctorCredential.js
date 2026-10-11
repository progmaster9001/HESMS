import mongoose from 'mongoose';
import { CREDENTIAL_TYPES, CREDENTIAL_VERIFICATION, QUALIFICATION_CATEGORIES } from '../lib/domain.js';
import { apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;
const text = (maxlength) => ({ type: String, trim: true, maxlength, default: null });

/**
 * One credential of a Doctor (`doctorId`, e.g. 'DR-0001'): a specialty qualification (`category`
 * board / fellowship / residency / other, and its `designation`), a PhilHealth accreditation, a PRC
 * license, BLS or ACLS. `_id` is 'CR-0001', 'CR-0002'… How a credential's status is worked out
 * (valid, expiring, expired…) is the frontend's DoctorsDirectory/credentialRules.js. Dates are
 * 'YYYY-MM-DD' or null.
 */
const doctorCredentialSchema = new Schema(
  {
    _id: { type: String, required: true },
    doctorId: { type: String, ref: 'Doctor', required: true, index: true },
    type: { type: String, enum: CREDENTIAL_TYPES, required: true },
    category: { type: String, enum: [...QUALIFICATION_CATEGORIES, null], default: null },
    designation: text(120),
    issuingOrganization: text(160),
    number: text(60),
    issueDate: { type: String, default: null },
    expirationDate: { type: String, default: null },
    verification: { type: String, enum: CREDENTIAL_VERIFICATION, default: 'pending' },
    remarks: text(500),
  },
  { timestamps: true }
);

doctorCredentialSchema.plugin(apiJson);

export const DoctorCredential = mongoose.model('DoctorCredential', doctorCredentialSchema);
