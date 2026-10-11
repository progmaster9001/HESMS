import { ApiError, ERROR_CODES } from '../api/errors';
import {
  CREDENTIAL_TYPES,
  DEFAULT_WARNING_DAYS,
  QUALIFICATION_CATEGORIES,
  STATUS_ORDER,
  VERIFICATION,
  credentialStatus,
  currentCredential,
  daysUntil,
  summarizeCredentials,
} from './credentialRules';

/**
 * The Doctors Directory's data service — the only module the screens talk to for doctors. For now
 * the records live in this browser only (localStorage, so edits survive a reload; it starts empty),
 * behind the same async, paginated interface a backend would offer, and it rejects bad input with
 * the API's own error shape (api/errors.js) so the forms already handle it. Swap the bodies for API
 * calls when the backend exists; nothing else changes.
 *
 * Doctors and credentials are separate records linked by `doctorId`; no employee record is ever
 * created or read.
 *
 *   listDoctors({ page, limit, search, specialty, affiliation, credentialType, validity, sortBy, sortOrder })
 *   getDirectorySummary() · listSpecialties() · getDoctor(id)
 *   createDoctor(input) · updateDoctor(id, input) · deleteDoctor(id)
 *   createCredential(doctorId, input) · updateCredential(id, input) · deleteCredential(id)
 *   listExpiringCredentials({ withinDays }) · getWarningDays() · setWarningDays(days)
 *   subscribeDoctors(listener) / getDoctorsRevision() — for re-reading after a change
 */

export const AFFILIATIONS = [
  { value: 'active', label: 'Active', color: 'teal' },
  { value: 'pending', label: 'Pending', color: 'yellow' },
  { value: 'inactive', label: 'Inactive', color: 'gray' },
];
export const affiliationOf = (value) => AFFILIATIONS.find((a) => a.value === value) ?? AFFILIATIONS[0];

const STORAGE_KEY = 'hhesms.doctorsDirectory.v1';
const LATENCY_MS = 120; // like a request, so loading states show

/* ---------- the store ---------- */

// Earlier versions started the directory with five sample doctors (DR-0001 to DR-0005, with their
// credentials CR-0001 to CR-0005); anything added by hand was numbered from 6 on. A browser that
// still has them drops them once, keeping everything else (and the numbering, so no id is reused).
const SAMPLE_IDS = new Set(['0001', '0002', '0003', '0004', '0005']);
const isSample = (id, prefix) => typeof id === 'string' && id.startsWith(prefix) && SAMPLE_IDS.has(id.slice(prefix.length));

function withoutSamples(saved) {
  if (saved.samplesRemoved) return saved;
  return {
    ...saved,
    doctors: saved.doctors.filter((d) => !isSample(d.id, 'DR-')),
    credentials: saved.credentials.filter((c) => !isSample(c.id, 'CR-') && !isSample(c.doctorId, 'DR-')),
    samplesRemoved: true,
  };
}

function loadState() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (saved?.doctors && saved?.credentials) {
      const cleaned = withoutSamples({ warningDays: DEFAULT_WARNING_DAYS, ...saved });
      if (cleaned !== saved) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
      return cleaned;
    }
  } catch {
    // no storage (private window, blocked) or unreadable: start empty
  }
  return { doctors: [], credentials: [], warningDays: DEFAULT_WARNING_DAYS, nextDoctor: 1, nextCredential: 1, samplesRemoved: true };
}

let state = loadState();
let revision = 0;
const listeners = new Set();

function commit(next) {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // kept in memory for this visit
  }
  revision += 1;
  listeners.forEach((listener) => listener());
}

export const subscribeDoctors = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getDoctorsRevision = () => revision;

const respond = (value) => new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS));
const invalid = (message, fields) => new ApiError({ status: 422, code: ERROR_CODES.VALIDATION_ERROR, message, fields });
const notFound = (what) => new ApiError({ status: 404, code: ERROR_CODES.NOT_FOUND, message: `${what} not found.` });

/* ---------- reading ---------- */

/** "Abrenica, Sheryl Lucille A., MD" */
export function doctorName(doctor) {
  const given = [doctor.firstName, doctor.middleInitial].filter(Boolean).join(' ');
  return [doctor.lastName, given, doctor.title].filter(Boolean).join(', ');
}

const options = () => ({ warningDays: state.warningDays });
const rowOf = (doctor) => {
  const credentials = state.credentials.filter((c) => c.doctorId === doctor.id);
  return { doctor, credentials, summary: summarizeCredentials(credentials, options()) };
};

/** Whether a row matches a credential-type choice (a qualification kind, or a credential type). */
function typeOf(filter) {
  if (filter === 'board' || filter === 'residency') return 'qualification';
  return filter;
}

/**
 * The directory's filtering, used by the table and both exports alike:
 *   search          doctor ID, name, or any of their credential numbers (case-insensitive)
 *   specialty       exact specialty
 *   affiliation     active | inactive | pending
 *   credentialType  board | residency | philhealth | prc | bls | acls — they have one recorded
 *   validity        a status: the doctor's overall status, or — with a credential type — the
 *                   status of their record of that kind ('notProvided' when they have none; a
 *                   residency never stands in for a board certification)
 */
export function matchesFilters(row, { search = '', specialty = '', affiliation = '', credentialType = '', validity = '' }) {
  const { doctor, credentials, summary } = row;
  const text = search.trim().toLowerCase();
  if (text) {
    const haystack = [doctor.id, doctorName(doctor), ...credentials.map((c) => c.number)].filter(Boolean).join(' ').toLowerCase();
    if (!haystack.includes(text)) return false;
  }
  if (specialty && doctor.specialty !== specialty) return false;
  if (affiliation && doctor.affiliation !== affiliation) return false;
  if (credentialType) {
    const type = typeOf(credentialType);
    const ofKind = credentials.filter((c) => c.type === type && (type !== 'qualification' || c.category === credentialType));
    if (ofKind.length === 0) return validity === 'notProvided';
    return !validity || credentialStatus(currentCredential(ofKind, type), options()) === validity;
  }
  return !validity || summary.overall === validity;
}

const SORTS = {
  name: (row) => doctorName(row.doctor).toLowerCase(),
  specialty: (row) => (row.doctor.specialty ?? '').toLowerCase(),
  affiliation: (row) => row.doctor.affiliation,
  status: (row) => STATUS_ORDER.indexOf(row.summary.overall),
};

/**
 * One page of doctors matching the filters: { data: [{ doctor, credentials, summary }], pagination }.
 * `limit: 'all'` returns every match (the exports), never cut by the page.
 */
export function listDoctors({ page = 1, limit = 10, sortBy = 'name', sortOrder = 'asc', ...filters } = {}) {
  const key = SORTS[sortBy] ? sortBy : 'name';
  const direction = sortOrder === 'desc' ? -1 : 1;
  const rows = state.doctors
    .map(rowOf)
    .filter((row) => matchesFilters(row, filters))
    .sort((a, b) => {
      const x = SORTS[key](a);
      const y = SORTS[key](b);
      return direction * (x < y ? -1 : x > y ? 1 : 0) || SORTS.name(a).localeCompare(SORTS.name(b));
    });
  const size = limit === 'all' ? Math.max(rows.length, 1) : Math.max(1, Number(limit) || 10);
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
  return respond({
    data: rows.slice((current - 1) * size, current * size),
    pagination: { page: current, limit: size, total: rows.length, totalPages },
  });
}

/** The summary cards: doctors in the directory, each counted once by their overall credential status. */
export function getDirectorySummary() {
  const rows = state.doctors.map(rowOf);
  const count = (status) => rows.filter((r) => r.summary.overall === status).length;
  return respond({
    total: rows.length,
    valid: count('valid'),
    expiringSoon: count('expiringSoon'),
    expired: count('expired'),
    incomplete: count('incomplete'),
    pending: count('pending'),
    warningDays: state.warningDays,
  });
}

export const listSpecialties = () => respond([...new Set(state.doctors.map((d) => d.specialty).filter(Boolean))].sort());

export function getDoctor(id) {
  const doctor = state.doctors.find((d) => d.id === id);
  return doctor ? respond(rowOf(doctor)) : Promise.reject(notFound('Doctor'));
}

/** Credentials expiring within `withinDays` (default: the warning threshold) or already expired, soonest first. */
export function listExpiringCredentials({ withinDays = state.warningDays } = {}) {
  const rows = state.credentials
    .map((credential) => ({ credential, daysLeft: daysUntil(credential.expirationDate) }))
    .filter(({ daysLeft }) => daysLeft !== null && daysLeft <= withinDays)
    .map(({ credential, daysLeft }) => ({
      credential,
      daysLeft,
      status: credentialStatus(credential, options()),
      doctor: state.doctors.find((d) => d.id === credential.doctorId),
    }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
  return respond(rows);
}

export const getWarningDays = () => state.warningDays;
export function setWarningDays(days) {
  const value = Math.round(Number(days));
  if (!Number.isFinite(value) || value < 1 || value > 365) return Promise.reject(invalid('Unable to save.', { warningDays: 'Between 1 and 365 days.' }));
  commit({ ...state, warningDays: value });
  return respond(value);
}

/* ---------- writing ---------- */

const text = (value, max) => {
  const t = typeof value === 'string' ? value.trim() : '';
  return t ? t.slice(0, max) : null;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (value, field, errors) => {
  if (value === null || value === undefined || value === '') return null;
  if (!DATE.test(value) || Number.isNaN(Date.parse(value))) {
    errors[field] = 'Enter a valid date.';
    return null;
  }
  return value;
};

function cleanDoctor(input) {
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
    affiliation: AFFILIATIONS.some((a) => a.value === input.affiliation) ? input.affiliation : null,
    remarks: text(input.remarks, 1000),
  };
  if (!doctor.lastName) errors.lastName = 'Enter the last name.';
  if (!doctor.firstName) errors.firstName = 'Enter the first name.';
  if (!doctor.specialty) errors.specialty = 'Enter the specialty or department.';
  if (!doctor.affiliation) errors.affiliation = 'Choose the affiliation status.';
  if (doctor.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(doctor.email)) errors.email = 'Enter a valid email address.';
  if (Object.keys(errors).length) throw invalid('Unable to save the doctor.', errors);
  return doctor;
}

export function createDoctor(input) {
  try {
    const doctor = { ...cleanDoctor(input), id: `DR-${String(state.nextDoctor).padStart(4, '0')}` };
    commit({ ...state, doctors: [...state.doctors, doctor], nextDoctor: state.nextDoctor + 1 });
    return respond(doctor);
  } catch (error) {
    return Promise.reject(error);
  }
}

export function updateDoctor(id, input) {
  try {
    const existing = state.doctors.find((d) => d.id === id);
    if (!existing) throw notFound('Doctor');
    const doctor = { ...existing, ...cleanDoctor(input) };
    commit({ ...state, doctors: state.doctors.map((d) => (d.id === id ? doctor : d)) });
    return respond(doctor);
  } catch (error) {
    return Promise.reject(error);
  }
}

/** Removes a doctor and every credential on their record. */
export function deleteDoctor(id) {
  if (!state.doctors.some((d) => d.id === id)) return Promise.reject(notFound('Doctor'));
  commit({
    ...state,
    doctors: state.doctors.filter((d) => d.id !== id),
    credentials: state.credentials.filter((c) => c.doctorId !== id),
  });
  return respond(null);
}

function cleanCredential(input) {
  const errors = {};
  const type = CREDENTIAL_TYPES.some((t) => t.value === input.type) ? input.type : null;
  const credential = {
    type,
    category: type === 'qualification' && QUALIFICATION_CATEGORIES.some((c) => c.value === input.category) ? input.category : null,
    designation: type === 'qualification' ? text(input.designation, 120) : null,
    issuingOrganization: text(input.issuingOrganization, 160),
    number: text(input.number, 60),
    issueDate: date(input.issueDate, 'issueDate', errors),
    expirationDate: date(input.expirationDate, 'expirationDate', errors),
    verification: VERIFICATION.some((v) => v.value === input.verification) ? input.verification : 'pending',
    remarks: text(input.remarks, 500),
  };
  if (!type) errors.type = 'Choose the credential type.';
  if (type === 'qualification' && !credential.category) errors.category = 'Choose the kind of qualification.';
  if (type === 'qualification' && !credential.designation) errors.designation = 'Enter the designation, e.g. Diplomate (DPBA).';
  if (credential.issueDate && credential.expirationDate && credential.expirationDate < credential.issueDate) {
    errors.expirationDate = "Can't be before the issue date.";
  }
  if (Object.keys(errors).length) throw invalid('Unable to save the credential.', errors);
  return credential;
}

export function createCredential(doctorId, input) {
  try {
    if (!state.doctors.some((d) => d.id === doctorId)) throw notFound('Doctor');
    const credential = { ...cleanCredential(input), id: `CR-${String(state.nextCredential).padStart(4, '0')}`, doctorId };
    commit({ ...state, credentials: [...state.credentials, credential], nextCredential: state.nextCredential + 1 });
    return respond(credential);
  } catch (error) {
    return Promise.reject(error);
  }
}

export function updateCredential(id, input) {
  try {
    const existing = state.credentials.find((c) => c.id === id);
    if (!existing) throw notFound('Credential');
    const credential = { ...existing, ...cleanCredential({ ...input, type: existing.type }) };
    commit({ ...state, credentials: state.credentials.map((c) => (c.id === id ? credential : c)) });
    return respond(credential);
  } catch (error) {
    return Promise.reject(error);
  }
}

export function deleteCredential(id) {
  if (!state.credentials.some((c) => c.id === id)) return Promise.reject(notFound('Credential'));
  commit({ ...state, credentials: state.credentials.filter((c) => c.id !== id) });
  return respond(null);
}
