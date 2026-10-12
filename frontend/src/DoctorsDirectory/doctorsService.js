import { apiClient } from '../api/client';
import { ApiError, ERROR_CODES } from '../api/errors';
import { onLiveChange } from '../hooks/useLiveUpdates';
import {
  DEFAULT_WARNING_DAYS,
  STATUS_ORDER,
  credentialStatus,
  currentCredential,
  daysUntil,
  summarizeCredentials,
} from './credentialRules';

/**
 * The Doctors Directory's data service — the only module the screens talk to for doctors. The
 * records are on the server (GET /doctors sends the whole directory — doctors, credentials and the
 * warning days — at most a few hundred doctors); it's kept here once loaded, and statuses, filters,
 * sorting and pages are worked out from it (credentialRules.js). Changes go to the API, which checks
 * them (its field messages show in the forms), and the copy here is refreshed — also when someone
 * changes the directory on another device (live updates).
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
 *   browserDoctors() / moveBrowserDoctors() — doctors saved in this browser before the server had them
 */

export const AFFILIATIONS = [
  { value: 'active', label: 'Active', color: 'teal' },
  { value: 'pending', label: 'Pending', color: 'yellow' },
  { value: 'inactive', label: 'Inactive', color: 'gray' },
];
export const affiliationOf = (value) => AFFILIATIONS.find((a) => a.value === value) ?? AFFILIATIONS[0];

/* ---------- the copy from the server ---------- */

let directory = null; // { doctors, credentials, warningDays } once loaded
let loading = null;
let revision = 0;
const listeners = new Set();

function load() {
  if (directory) return Promise.resolve(directory);
  if (!loading) {
    loading = apiClient.get('/doctors').then(
      (body) => {
        directory = body.data;
        loading = null;
        return directory;
      },
      (error) => {
        loading = null;
        throw error;
      }
    );
  }
  return loading;
}

/** Forget the copy and tell the screens to read again. */
function changed() {
  directory = null;
  revision += 1;
  listeners.forEach((listener) => listener());
}

// Someone changed the directory elsewhere (or the live connection was lost and is back).
onLiveChange((resources) => {
  if (!resources || resources.includes('doctors')) changed();
});

/** Read the directory again after a change made here outside this file (the Excel import). */
export const refreshDoctors = () => changed();

export const subscribeDoctors = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getDoctorsRevision = () => revision;

const copy = (value) => structuredClone(value);

/* ---------- reading ---------- */

/** "Abrenica, Sheryl Lucille A., MD" */
export function doctorName(doctor) {
  const given = [doctor.firstName, doctor.middleInitial].filter(Boolean).join(' ');
  return [doctor.lastName, given, doctor.title].filter(Boolean).join(', ');
}

const optionsOf = (data) => ({ warningDays: data.warningDays });
const rowOf = (data, doctor) => {
  const credentials = data.credentials.filter((c) => c.doctorId === doctor.id);
  return { doctor, credentials, summary: summarizeCredentials(credentials, optionsOf(data)) };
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
export function matchesFilters(row, { search = '', specialty = '', affiliation = '', credentialType = '', validity = '' }, options = {}) {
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
    return !validity || credentialStatus(currentCredential(ofKind, type), options) === validity;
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
export async function listDoctors({ page = 1, limit = 10, sortBy = 'name', sortOrder = 'asc', ...filters } = {}) {
  const data = await load();
  const key = SORTS[sortBy] ? sortBy : 'name';
  const direction = sortOrder === 'desc' ? -1 : 1;
  const rows = data.doctors
    .map((doctor) => rowOf(data, doctor))
    .filter((row) => matchesFilters(row, filters, optionsOf(data)))
    .sort((a, b) => {
      const x = SORTS[key](a);
      const y = SORTS[key](b);
      return direction * (x < y ? -1 : x > y ? 1 : 0) || SORTS.name(a).localeCompare(SORTS.name(b));
    });
  const size = limit === 'all' ? Math.max(rows.length, 1) : Math.max(1, Number(limit) || 10);
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
  return copy({
    data: rows.slice((current - 1) * size, current * size),
    pagination: { page: current, limit: size, total: rows.length, totalPages },
  });
}

/** The summary cards: doctors in the directory, each counted once by their overall credential status. */
export async function getDirectorySummary() {
  const data = await load();
  const rows = data.doctors.map((doctor) => rowOf(data, doctor));
  const count = (status) => rows.filter((r) => r.summary.overall === status).length;
  return {
    total: rows.length,
    valid: count('valid'),
    expiringSoon: count('expiringSoon'),
    expired: count('expired'),
    incomplete: count('incomplete'),
    pending: count('pending'),
    warningDays: data.warningDays,
  };
}

export async function listSpecialties() {
  const data = await load();
  return [...new Set(data.doctors.map((d) => d.specialty).filter(Boolean))].sort();
}

export async function getDoctor(id) {
  const data = await load();
  const doctor = data.doctors.find((d) => d.id === id);
  if (!doctor) throw new ApiError({ status: 404, code: ERROR_CODES.NOT_FOUND, message: 'Doctor not found.' });
  return copy(rowOf(data, doctor));
}

/** Credentials expiring within `withinDays` (default: the warning threshold) or already expired, soonest first. */
export async function listExpiringCredentials({ withinDays } = {}) {
  const data = await load();
  const days = withinDays ?? data.warningDays;
  return copy(
    data.credentials
      .map((credential) => ({ credential, daysLeft: daysUntil(credential.expirationDate) }))
      .filter(({ daysLeft }) => daysLeft !== null && daysLeft <= days)
      .map(({ credential, daysLeft }) => ({
        credential,
        daysLeft,
        status: credentialStatus(credential, optionsOf(data)),
        doctor: data.doctors.find((d) => d.id === credential.doctorId),
      }))
      .sort((a, b) => a.daysLeft - b.daysLeft)
  );
}

/** The warning days as last loaded (the directory loads before anything shows them). */
export const getWarningDays = () => directory?.warningDays ?? DEFAULT_WARNING_DAYS;

/* ---------- writing (the API checks everything; its field messages reach the forms) ---------- */

async function write(request) {
  const body = await request;
  changed();
  return body?.data ?? null;
}

export const setWarningDays = (days) => write(apiClient.put('/doctors/settings', { warningDays: days })).then((d) => d.warningDays);
export const createDoctor = (input) => write(apiClient.post('/doctors', input));
export const updateDoctor = (id, input) => write(apiClient.put(`/doctors/${encodeURIComponent(id)}`, input));
/** Removes a doctor and every credential on their record. */
export const deleteDoctor = (id) => write(apiClient.delete(`/doctors/${encodeURIComponent(id)}`));
export const createCredential = (doctorId, input) => write(apiClient.post(`/doctors/${encodeURIComponent(doctorId)}/credentials`, input));
export const updateCredential = (id, input) => write(apiClient.put(`/doctor-credentials/${encodeURIComponent(id)}`, input));
export const deleteCredential = (id) => write(apiClient.delete(`/doctor-credentials/${encodeURIComponent(id)}`));

/* ---------- doctors saved in this browser (before the directory moved to the server) ---------- */

const LEGACY_KEY = 'hhesms.doctorsDirectory.v1';
// The sample doctors early versions started with (DR-0001 to DR-0005, credentials CR-0001 to
// CR-0005) aren't real records; anything added by hand was numbered from 6 on.
const SAMPLE_NUMBERS = new Set(['0001', '0002', '0003', '0004', '0005']);
const isSample = (id, prefix) => typeof id === 'string' && id.startsWith(prefix) && SAMPLE_NUMBERS.has(id.slice(prefix.length));

/** { doctors, credentials } this browser still holds (the samples left out), or null when none. */
export function browserDoctors() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LEGACY_KEY) ?? 'null');
    const doctors = (saved?.doctors ?? []).filter((d) => saved.samplesRemoved || !isSample(d.id, 'DR-'));
    if (doctors.length === 0) {
      if (saved) window.localStorage.removeItem(LEGACY_KEY); // nothing worth keeping
      return null;
    }
    const ids = new Set(doctors.map((d) => d.id));
    return { doctors, credentials: (saved.credentials ?? []).filter((c) => ids.has(c.doctorId)) };
  } catch {
    return null;
  }
}

/** Sends them to the server (each gets a new Doctor ID there), then forgets them here. */
export async function moveBrowserDoctors() {
  const local = browserDoctors();
  if (!local) return { doctors: 0, credentials: 0, skipped: 0 };
  const result = await write(apiClient.post('/doctors/import', local));
  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // storage blocked: nothing to forget
  }
  return result;
}
