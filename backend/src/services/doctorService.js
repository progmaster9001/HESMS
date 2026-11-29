import {
  CREDENTIAL_TYPES,
  CREDENTIAL_VERIFICATION,
  DEFAULT_DOCTOR_WARNING_DAYS,
  DOCTOR_AFFILIATIONS,
  QUALIFICATION_CATEGORIES,
} from '../lib/domain.js';
import { notFound, validationError } from '../lib/httpErrors.js';
import { isValidDate } from '../lib/validation.js';
import { Doctor, DoctorCredential, Setting } from '../models/index.js';
import { deleteFiles, describeFile } from './fileService.js';

/**
 * The Doctors Directory: doctors (not employees), their credentials and the directory's one
 * setting, how many days ahead a credential counts as expiring soon. The whole directory is sent
 * in one piece (GET /doctors) - it's at most a few hundred doctors - and the frontend works out
 * statuses, filters, sorts and pages from it (DoctorsDirectory/credentialRules.js).
 *
 * Doctor IDs are 'DR-0001', 'DR-0002'…, credentials 'CR-0001'…, from counters kept with the setting
 * ('doctors' Setting) - never reused, even after a deletion.
 */

const SETTINGS_ID = 'doctors';

/* ---------- validation (the same rules and messages as the forms) ---------- */

const text = (value, max) => {
  const t = typeof value === 'string' ? value.trim() : '';
  return t ? t.slice(0, max) : null;
};

const date = (value, field, errors) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !isValidDate(value)) {
    errors[field] = 'Enter a valid date.';
    return null;
  }
  return value;
};

function cleanDoctor(input = {}) {
  const errors = {};
  const doctor = {
    lastName: text(input.lastName, 80),
    firstName: text(input.firstName, 80),
    middleInitial: text(input.middleInitial, 20),
    title: text(input.title, 30),
    specialty: text(input.specialty, 80),
    subspecialty: text(input.subspecialty, 80),
    email: text(input.email, 120),
    phone: text(input.phone, 40),
    affiliation: DOCTOR_AFFILIATIONS.includes(input.affiliation) ? input.affiliation : null,
    remarks: text(input.remarks, 1000),
  };
  if (!doctor.lastName) errors.lastName = 'Enter the last name.';
  if (!doctor.firstName) errors.firstName = 'Enter the first name.';
  if (!doctor.specialty) errors.specialty = 'Enter the specialty or department.';
  if (!doctor.affiliation) errors.affiliation = 'Choose the affiliation status.';
  if (doctor.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(doctor.email)) errors.email = 'Enter a valid email address.';
  return { doctor, errors };
}

function cleanCredential(input = {}) {
  const errors = {};
  const type = CREDENTIAL_TYPES.includes(input.type) ? input.type : null;
  const credential = {
    type,
    category: type === 'qualification' && QUALIFICATION_CATEGORIES.includes(input.category) ? input.category : null,
    designation: type === 'qualification' ? text(input.designation, 120) : null,
    issuingOrganization: text(input.issuingOrganization, 160),
    number: text(input.number, 60),
    issueDate: date(input.issueDate, 'issueDate', errors),
    expirationDate: date(input.expirationDate, 'expirationDate', errors),
    verification: CREDENTIAL_VERIFICATION.includes(input.verification) ? input.verification : 'pending',
    remarks: text(input.remarks, 500),
  };
  if (!type) errors.type = 'Choose the credential type.';
  if (type === 'qualification' && !credential.category) errors.category = 'Choose the kind of qualification.';
  if (type === 'qualification' && !credential.designation) errors.designation = 'Enter the designation, e.g. Diplomate (DPBA).';
  if (credential.issueDate && credential.expirationDate && credential.expirationDate < credential.issueDate) {
    errors.expirationDate = "Can't be before the issue date.";
  }
  return { credential, errors };
}

/**
 * The photo to save: undefined when `photo` wasn't sent (the current one stays), null for none,
 * otherwise the uploaded image's { fileId, name, size, type } as GridFS recorded it (what the
 * client says about the file isn't trusted - only its fileId is used).
 */
async function cleanPhoto(value, errors) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const file = await describeFile(typeof value === 'string' ? value : value?.fileId);
  if (!file || !file.type.startsWith('image/')) {
    errors.photo = 'Choose an image file for the photo.';
    return undefined;
  }
  return file;
}

function assertValid(errors, message) {
  if (Object.keys(errors).length > 0) throw validationError(errors, message);
}

/* ---------- numbering ---------- */

const highest = async (Model, prefix) => {
  const ids = await Model.find({ _id: new RegExp(`^${prefix}\\d+$`) }, { _id: 1 }).lean();
  return ids.reduce((max, { _id }) => Math.max(max, Number(_id.slice(prefix.length))), 0);
};

/** The next 'DR-0007' (or 'CR-…'): the counter, kept above anything already there (e.g. after a restore). */
async function nextId(Model, prefix, counter) {
  const path = `value.${counter}`;
  await Setting.updateOne({ _id: SETTINGS_ID }, { $max: { [path]: await highest(Model, prefix) } }, { upsert: true });
  const doc = await Setting.findOneAndUpdate({ _id: SETTINGS_ID }, { $inc: { [path]: 1 } }, { new: true, lean: true });
  return `${prefix}${String(doc.value[counter]).padStart(4, '0')}`;
}

/* ---------- reading ---------- */

async function warningDays() {
  const settings = await Setting.findById(SETTINGS_ID).lean();
  return settings?.value?.warningDays ?? DEFAULT_DOCTOR_WARNING_DAYS;
}

/** GET /doctors - { doctors, credentials, warningDays }, in ID order. */
export async function getDirectory() {
  const [doctors, credentials, days] = await Promise.all([
    Doctor.find().sort({ _id: 1 }),
    DoctorCredential.find().sort({ _id: 1 }),
    warningDays(),
  ]);
  return { doctors, credentials, warningDays: days };
}

/* ---------- writing ---------- */

/** What's wrong with a doctor's details, as { field: message } - empty when they'd save (the import's preview). */
export const doctorErrors = (body) => cleanDoctor(body).errors;

export async function createDoctor(body) {
  const { doctor, errors } = cleanDoctor(body);
  const photo = await cleanPhoto(body?.photo, errors);
  assertValid(errors, 'Unable to save the doctor.');
  if (photo !== undefined) doctor.photo = photo;
  return Doctor.create({ ...doctor, _id: await nextId(Doctor, 'DR-', 'nextDoctor') });
}

export async function updateDoctor(id, body) {
  const existing = await Doctor.findById(String(id));
  if (!existing) throw notFound('Doctor');
  const { doctor, errors } = cleanDoctor(body);
  const photo = await cleanPhoto(body?.photo, errors);
  assertValid(errors, 'Unable to save the doctor.');
  if (photo !== undefined) doctor.photo = photo;
  const previousPhotoId = existing.photo?.fileId;
  existing.set(doctor);
  const saved = await existing.save();
  // A replaced or removed photo's file isn't kept.
  if (previousPhotoId && previousPhotoId !== saved.photo?.fileId) await deleteFiles([previousPhotoId]);
  return saved;
}

/** Removes a doctor, their photo file and every credential on their record. */
export async function deleteDoctor(id) {
  const existing = await Doctor.findById(String(id));
  if (!existing) throw notFound('Doctor');
  const photoId = existing.photo?.fileId;
  await DoctorCredential.deleteMany({ doctorId: existing._id });
  await existing.deleteOne();
  if (photoId) await deleteFiles([photoId]);
}

export async function createCredential(doctorId, body) {
  if (!(await Doctor.exists({ _id: String(doctorId) }))) throw notFound('Doctor');
  const { credential, errors } = cleanCredential(body);
  assertValid(errors, 'Unable to save the credential.');
  return DoctorCredential.create({ ...credential, doctorId: String(doctorId), _id: await nextId(DoctorCredential, 'CR-', 'nextCredential') });
}

/** A credential keeps its type; everything else can change. */
export async function updateCredential(id, body) {
  const existing = await DoctorCredential.findById(String(id));
  if (!existing) throw notFound('Credential');
  const { credential, errors } = cleanCredential({ ...body, type: existing.type });
  assertValid(errors, 'Unable to save the credential.');
  existing.set(credential);
  return existing.save();
}

export async function deleteCredential(id) {
  const existing = await DoctorCredential.findById(String(id));
  if (!existing) throw notFound('Credential');
  await existing.deleteOne();
}

/** PUT /doctors/settings { warningDays } - 1 to 365. */
export async function updateSettings(body) {
  const value = Math.round(Number(body?.warningDays));
  if (!Number.isFinite(value) || value < 1 || value > 365) throw validationError({ warningDays: 'Between 1 and 365 days.' }, 'Unable to save.');
  await Setting.updateOne({ _id: SETTINGS_ID }, { $set: { 'value.warningDays': value } }, { upsert: true });
  return { warningDays: value };
}

/**
 * POST /doctors/import - doctors and credentials saved in a browser before the directory moved to
 * the server (the frontend offers to move them once). Each gets a new ID here; credentials follow
 * their doctor. Records that don't pass the usual checks are skipped and counted.
 */
export async function importDoctors(body) {
  const doctors = Array.isArray(body?.doctors) ? body.doctors.slice(0, 2000) : [];
  const credentials = Array.isArray(body?.credentials) ? body.credentials.slice(0, 10000) : [];
  const newIdOf = new Map();
  let skipped = 0;
  for (const input of doctors) {
    const { doctor, errors } = cleanDoctor(input);
    if (Object.keys(errors).length > 0) { skipped += 1; continue; }
    const created = await Doctor.create({ ...doctor, _id: await nextId(Doctor, 'DR-', 'nextDoctor') });
    if (typeof input?.id === 'string') newIdOf.set(input.id, created._id);
  }
  let credentialCount = 0;
  for (const input of credentials) {
    const doctorId = newIdOf.get(input?.doctorId);
    const { credential, errors } = cleanCredential(input);
    if (!doctorId || Object.keys(errors).length > 0) { skipped += 1; continue; }
    await DoctorCredential.create({ ...credential, doctorId, _id: await nextId(DoctorCredential, 'CR-', 'nextCredential') });
    credentialCount += 1;
  }
  return { doctors: newIdOf.size, credentials: credentialCount, skipped };
}
