import mongoose from 'mongoose';
import { DOCTOR_AFFILIATIONS } from '../lib/domain.js';
import { apiJson } from '../lib/serialize.js';

const { Schema } = mongoose;
const text = (maxlength) => ({ type: String, trim: true, maxlength, default: null });

/**
 * A doctor in the Doctors Directory — affiliated with the institution, not an employee (no
 * employee record is made or read). `_id` is the Doctor ID people see and search: 'DR-0001',
 * 'DR-0002'… (numbered by services/doctorService.js, never reused). Their credentials are
 * DoctorCredential records. Unknown details are null.
 */
const doctorSchema = new Schema(
  {
    _id: { type: String, required: true },
    lastName: { ...text(80), required: true },
    firstName: { ...text(80), required: true },
    middleInitial: text(20),
    title: text(30),
    specialty: { ...text(80), required: true },
    subspecialty: text(80),
    email: text(120),
    phone: text(40),
    affiliation: { type: String, enum: DOCTOR_AFFILIATIONS, required: true },
    remarks: text(1000),
  },
  { timestamps: true }
);

doctorSchema.plugin(apiJson);

export const Doctor = mongoose.model('Doctor', doctorSchema);
