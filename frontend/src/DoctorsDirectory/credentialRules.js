/**
 * The Doctors Directory's credential rules — the ONE place a credential's status is worked out, used
 * by the summary cards, the table, the filters, a doctor's profile and both exports.
 *
 * A doctor's credentials, each its own record (doctor ↔ credentials by `doctorId`):
 *   qualification  specialty board qualification or training — `category`: board certification,
 *                  residency training (a training record, never counted as a board certification),
 *                  fellowship or other; `designation` e.g. "Diplomate (DPBA)"
 *   philhealth     PhilHealth accreditation
 *   prc            PRC license
 *   bls            Basic Life Support (its own record and dates)
 *   acls           Advanced Cardiovascular Life Support (its own record and dates)
 *
 * One credential's status, first rule that applies:
 *   expired               an expiration date before today
 *   expiringSoon          an expiration date within the warning threshold (default 90 days)
 *   incomplete            a detail that type needs is missing (see REQUIRED_FIELDS)
 *   pending               not verified yet
 *   valid                 everything there, verified, not expiring
 * An unknown date is never read as expired, and a qualification without an expiration date (most
 * board certificates and training) isn't incomplete for lacking one.
 *
 * A doctor's status for a TYPE: `notProvided` when they have no record of it, otherwise the status
 * of their current record (the latest expiration; for qualifications, the highest category).
 *
 * A doctor's OVERALL credential status, over REQUIRED_TYPES: expired if any is expired, else
 * expiringSoon if any is expiring, else incomplete if any is missing or incomplete, else pending if
 * any awaits verification, else valid. The summary cards count DOCTORS by this overall status.
 */

export const CREDENTIAL_TYPES = [
  { value: 'qualification', label: 'Specialty board qualification', short: 'Board / training' },
  { value: 'philhealth', label: 'PhilHealth accreditation', short: 'PhilHealth' },
  { value: 'prc', label: 'PRC license', short: 'PRC' },
  { value: 'bls', label: 'Basic Life Support (BLS)', short: 'BLS' },
  { value: 'acls', label: 'Advanced Cardiovascular Life Support (ACLS)', short: 'ACLS' },
];
export const credentialTypeLabel = (type) => CREDENTIAL_TYPES.find((t) => t.value === type)?.label ?? type;

/** Kinds of specialty qualification; residency training is a training record, not a board certification. */
export const QUALIFICATION_CATEGORIES = [
  { value: 'board', label: 'Board certification' },
  { value: 'fellowship', label: 'Fellowship' },
  { value: 'residency', label: 'Residency training' },
  { value: 'other', label: 'Other qualification' },
];
const CATEGORY_RANK = { board: 0, fellowship: 1, residency: 2, other: 3 };
export const qualificationCategoryLabel = (value) => QUALIFICATION_CATEGORIES.find((c) => c.value === value)?.label ?? '';

/** The credential type filter: qualifications split by kind, so "Residency training" is its own choice. */
export const CREDENTIAL_FILTERS = [
  { value: 'board', label: 'Board certification' },
  { value: 'residency', label: 'Residency training' },
  { value: 'philhealth', label: 'PhilHealth accreditation' },
  { value: 'prc', label: 'PRC license' },
  { value: 'bls', label: 'BLS' },
  { value: 'acls', label: 'ACLS' },
];

export const VERIFICATION = [
  { value: 'verified', label: 'Verified' },
  { value: 'pending', label: 'Pending verification' },
];

/** The credentials every doctor is expected to have, for the overall status. */
export const REQUIRED_TYPES = ['qualification', 'philhealth', 'prc', 'bls', 'acls'];

/** What each type needs before it's complete (beyond being verified). */
export const REQUIRED_FIELDS = {
  qualification: ['designation'],
  philhealth: ['number', 'expirationDate'],
  prc: ['number', 'expirationDate'],
  bls: ['expirationDate'],
  acls: ['expirationDate'],
};
export const FIELD_LABELS = {
  designation: 'designation',
  number: 'number',
  expirationDate: 'expiration date',
  issuingOrganization: 'issuing organization',
};

/** Statuses, most urgent first, with how they're shown (Mantine colours). */
export const STATUSES = {
  expired: { label: 'Expired', color: 'red' },
  expiringSoon: { label: 'Expiring Soon', color: 'orange' },
  incomplete: { label: 'Incomplete', color: 'yellow' },
  notProvided: { label: 'Not Provided', color: 'gray' },
  pending: { label: 'Pending Verification', color: 'blue' },
  valid: { label: 'Valid', color: 'teal' },
};
export const STATUS_ORDER = ['expired', 'expiringSoon', 'incomplete', 'notProvided', 'pending', 'valid'];
export const statusLabel = (status) => STATUSES[status]?.label ?? '';

export const DEFAULT_WARNING_DAYS = 90;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (key) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / 86_400_000;
export const todayKey = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Days from today until `dateKey` (negative = past), or null for no / an invalid date. */
export function daysUntil(dateKey, today = todayKey()) {
  if (!dateKey || !DATE.test(dateKey)) return null;
  return dayNumber(dateKey) - dayNumber(today);
}

/** The details a credential lacks (labels), per REQUIRED_FIELDS. */
export function missingFields(credential) {
  return (REQUIRED_FIELDS[credential.type] ?? []).filter((field) => !credential[field]).map((field) => FIELD_LABELS[field] ?? field);
}

/** One credential's status (see the rules above). */
export function credentialStatus(credential, { warningDays = DEFAULT_WARNING_DAYS, today = todayKey() } = {}) {
  const days = daysUntil(credential.expirationDate, today);
  if (days !== null && days < 0) return 'expired';
  if (days !== null && days <= warningDays) return 'expiringSoon';
  if (missingFields(credential).length > 0) return 'incomplete';
  if (credential.verification !== 'verified') return 'pending';
  return 'valid';
}

/** The record that stands for a type: the highest qualification, or the latest-expiring (newest) one. */
export function currentCredential(credentials, type) {
  const ofType = credentials.filter((c) => c.type === type);
  if (ofType.length === 0) return null;
  return [...ofType].sort((a, b) => {
    if (type === 'qualification') {
      const rank = (CATEGORY_RANK[a.category] ?? 9) - (CATEGORY_RANK[b.category] ?? 9);
      if (rank) return rank;
    }
    return (b.expirationDate ?? '').localeCompare(a.expirationDate ?? '') || (b.issueDate ?? '').localeCompare(a.issueDate ?? '');
  })[0];
}

/** The most urgent of `statuses` (STATUS_ORDER). */
export const worstStatus = (statuses) => STATUS_ORDER.find((s) => statuses.includes(s)) ?? 'valid';

/**
 * Everything the screens need about one doctor's credentials:
 *   { byType: { [type]: { credential, status } }, overall, issues: string[] }
 * `issues`: what's missing or unverified, in words (the profile's checklist).
 */
export function summarizeCredentials(credentials, options = {}) {
  const byType = Object.fromEntries(
    CREDENTIAL_TYPES.map(({ value }) => {
      const credential = currentCredential(credentials, value);
      return [value, { credential, status: credential ? credentialStatus(credential, options) : 'notProvided' }];
    })
  );
  const required = REQUIRED_TYPES.map((type) => byType[type].status);
  const overall = required.includes('expired')
    ? 'expired'
    : required.includes('expiringSoon')
      ? 'expiringSoon'
      : required.some((s) => s === 'incomplete' || s === 'notProvided')
        ? 'incomplete'
        : required.includes('pending')
          ? 'pending'
          : 'valid';
  const issues = REQUIRED_TYPES.flatMap((type) => {
    const { credential, status } = byType[type];
    const name = CREDENTIAL_TYPES.find((t) => t.value === type).short;
    if (!credential) return [`${name}: not provided`];
    const missing = missingFields(credential);
    return [
      ...(status === 'expired' ? [`${name}: expired`] : []),
      ...(status === 'expiringSoon' ? [`${name}: expiring soon`] : []),
      ...(missing.length ? [`${name}: no ${missing.join(' or ')}`] : []),
      ...(credential.verification !== 'verified' ? [`${name}: not verified yet`] : []),
    ];
  });
  return { byType, overall, issues };
}

/** 'YYYY-MM-DD' → "Mar 5, 2027"; '' for none. */
export function formatDay(dateKey) {
  if (!dateKey || !DATE.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
