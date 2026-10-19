import {
  DEFAULT_BRANDING,
  DEFAULT_POLICY,
  DEFAULT_PRINT_SETTINGS,
  HEADER_ALIGNS,
  MAX_INLINE_IMAGE_CHARS,
  MAX_SIGNATORY_LABEL,
  PAPER_KEYS,
  STANDING_SIGNATORIES,
} from '../lib/domain.js';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { Checker, isObjectId } from '../lib/validation.js';
import { Employee, Position, Setting } from '../models/index.js';

/**
 * Organisation-wide settings — one record per kind, shared by every client (never per user or per
 * browser). A kind that has never been saved reads as its defaults.
 */
const DEFAULTS = { policy: DEFAULT_POLICY, branding: DEFAULT_BRANDING, print: DEFAULT_PRINT_SETTINGS };

export async function getSettings(kind) {
  const doc = await Setting.findById(kind).lean();
  return { ...DEFAULTS[kind], ...(doc?.value ?? {}) };
}

async function save(kind, value) {
  await Setting.updateOne({ _id: kind }, { $set: { value } }, { upsert: true });
  return getSettings(kind);
}

/** '' or a data:image/... URL (the frontend downsizes images before sending them). */
function inlineImage(check, value, field) {
  const image = check.string(value, field, { max: MAX_INLINE_IMAGE_CHARS, trim: false });
  if (image && !/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(image)) {
    check.error(field, 'Must be a PNG, JPG, GIF, WebP or SVG image.');
  }
  return image;
}

export async function updatePolicy(body) {
  const check = new Checker();
  const value = {
    baseLeaveCredits: check.number(body.baseLeaveCredits, 'baseLeaveCredits', { required: true, min: 0, max: 365, message: 'Enter 0 or more.' }),
    workingDayThresholdPerPeriod: check.number(body.workingDayThresholdPerPeriod, 'workingDayThresholdPerPeriod', {
      required: true,
      min: 0.5,
      max: 31,
      message: 'Enter a number from 0.5 to 31.',
    }),
    licenseExpiryWarningDays: check.number(body.licenseExpiryWarningDays, 'licenseExpiryWarningDays', {
      integer: true,
      min: 1,
      max: 730,
      fallback: DEFAULT_POLICY.licenseExpiryWarningDays,
      message: 'Enter a whole number of days from 1 to 730.',
    }),
    // Attendance rules, in whole minutes (see DEFAULT_POLICY in lib/domain.js).
    ...Object.fromEntries(
      [
        ['lateGraceMinutes', 240],
        ['undertimeGraceMinutes', 240],
        ['clockInWindowMinutes', 720],
        ['clockOutWindowMinutes', 720],
      ].map(([field, max]) => [
        field,
        check.number(body[field], field, {
          integer: true,
          min: 0,
          max,
          fallback: DEFAULT_POLICY[field],
          message: `Enter a whole number of minutes from 0 to ${max}.`,
        }),
      ])
    ),
    attendanceSnackbarSeconds: check.number(body.attendanceSnackbarSeconds, 'attendanceSnackbarSeconds', {
      integer: true,
      min: 2,
      max: 120,
      fallback: DEFAULT_POLICY.attendanceSnackbarSeconds,
      message: 'Enter a whole number of seconds from 2 to 120.',
    }),
  };
  check.done('Unable to save configuration.');
  return save('policy', value);
}

/** The logo formats the setup takes, by file extension. */
const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', gif: 'image/gif', webp: 'image/webp' };

/**
 * GET /settings/branding — the sidebar's name and logo (also on the sign-in page): { appName,
 * logoImage }. Set by the setup, not in the app: BRANDING_DIR (backend\.env, the install's
 * config\branding) holds name.txt and logo.<ext>, and `logoImage` is then the logo's address
 * (GET /settings/branding/logo, its version in the query so browsers keep it until it changes).
 * Without BRANDING_DIR (development, or a server the setup hasn't updated yet): the ones older
 * versions kept in the database, or none.
 */
export async function getBranding() {
  const dir = process.env.BRANDING_DIR;
  if (!dir) return getSettings('branding');
  const appName = await readFile(path.join(dir, 'name.txt'), 'utf8').then(
    (text) => text.replace(/^\uFEFF/, '').trim().slice(0, 100),
    () => ''
  );
  const logo = await brandingLogo();
  return { appName, logoImage: logo ? `/api/settings/branding/logo?v=${Math.round(logo.mtimeMs)}` : '' };
}

/** The setup's logo file in BRANDING_DIR: { file, type, mtimeMs }, or null when there's none. */
export async function brandingLogo() {
  const dir = process.env.BRANDING_DIR;
  if (!dir) return null;
  const extOf = (name) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const name = (await readdir(dir).catch(() => [])).find((n) => /^logo\.[a-z]+$/i.test(n) && LOGO_TYPES[extOf(n)]);
  if (!name) return null;
  const file = path.join(dir, name);
  const info = await stat(file).catch(() => null);
  return info ? { file, type: LOGO_TYPES[extOf(name)], mtimeMs: info.mtimeMs } : null;
}

/** A signature label: optional text, at most MAX_SIGNATORY_LABEL characters. */
function label(check, value, field, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') {
    check.error(field, 'Must be text.');
    return fallback;
  }
  const text = value.trim();
  if (text.length > MAX_SIGNATORY_LABEL) check.error(field, `At most ${MAX_SIGNATORY_LABEL} characters.`);
  return text;
}

/** The labels of the lines picked per schedule (4; missing ones keep their defaults). */
function signatoryLabels(check, value) {
  const given = check.array(value, 'signatoryLabels', { max: DEFAULT_PRINT_SETTINGS.signatoryLabels.length });
  return DEFAULT_PRINT_SETTINGS.signatoryLabels.map((fallback, i) => label(check, given[i], `signatoryLabels.${i}`, fallback));
}

/**
 * The standing signatories (2): each switched on or off, with a label and who signs — required while
 * on: an employee in a position that can sign (Employee Management › Positions), or (`custom`) a
 * name and position typed in.
 */
async function standingSignatories(check, value) {
  const given = check.array(value, 'standingSignatories', { max: STANDING_SIGNATORIES });
  const rows = DEFAULT_PRINT_SETTINGS.standingSignatories.map((fallback, i) => {
    const row = given[i] && typeof given[i] === 'object' ? given[i] : {};
    const field = `standingSignatories.${i}`;
    const custom = check.boolean(row.custom, `${field}.custom`, false);
    const employeeId = !custom && typeof row.employeeId === 'string' ? row.employeeId : '';
    if (employeeId && !isObjectId(employeeId)) check.error(`${field}.employeeId`, 'Not a valid reference.');
    return {
      enabled: check.boolean(row.enabled, `${field}.enabled`, false),
      employeeId,
      label: label(check, row.label, `${field}.label`, fallback.label),
      custom,
      name: check.string(row.name, `${field}.name`, { max: 120 }),
      title: check.string(row.title, `${field}.title`, { max: 120 }),
    };
  });
  const chosen = rows.filter((r) => r.employeeId && isObjectId(r.employeeId));
  if (chosen.length > 0) {
    const employees = await Employee.find({ _id: { $in: chosen.map((r) => r.employeeId) } }, { position: 1 }).lean();
    const signing = new Set((await Position.find({ canSign: true }, { name: 1 }).lean()).map((p) => p.name));
    rows.forEach((row, i) => {
      if (!row.employeeId) return;
      const employee = employees.find((e) => String(e._id) === row.employeeId);
      if (!employee || !signing.has(employee.position)) {
        check.error(`standingSignatories.${i}.employeeId`, 'Choose someone in a position that can sign.');
      }
    });
  }
  rows.forEach((row, i) => {
    if (!row.enabled) return;
    if (row.custom && !row.name) check.error(`standingSignatories.${i}.name`, "Enter who signs, or switch this off.");
    if (!row.custom && !row.employeeId) check.error(`standingSignatories.${i}.employeeId`, 'Choose who signs, or switch this off.');
  });
  if (chosen.length === 2 && chosen[0].employeeId === chosen[1].employeeId) {
    check.error('standingSignatories.1.employeeId', 'Already the other standing signatory.');
  }
  return rows;
}

const NAME_CASES = ['none', 'upper', 'title'];
const SIGNATORY_BOTTOM_MAX = 90; // mm (Print Settings' slider goes to 70)
const NAME_FORMATS = ['first', 'last'];

export async function updatePrint(body) {
  const check = new Checker();
  const value = {
    headerImage: inlineImage(check, body.headerImage, 'headerImage'),
    headerAlign: check.oneOf(body.headerAlign, 'headerAlign', HEADER_ALIGNS, { fallback: DEFAULT_PRINT_SETTINGS.headerAlign }),
    headerImageHeight: check.number(body.headerImageHeight, 'headerImageHeight', {
      min: 5,
      max: 100,
      fallback: DEFAULT_PRINT_SETTINGS.headerImageHeight,
    }),
    showTitle: check.boolean(body.showTitle, 'showTitle', DEFAULT_PRINT_SETTINGS.showTitle),
    showLegend: check.boolean(body.showLegend, 'showLegend', DEFAULT_PRINT_SETTINGS.showLegend),
    showConfidentialNote: check.boolean(body.showConfidentialNote, 'showConfidentialNote', DEFAULT_PRINT_SETTINGS.showConfidentialNote),
    showDates: check.boolean(body.showDates, 'showDates', DEFAULT_PRINT_SETTINGS.showDates),
    showSignatoryLabels: check.boolean(body.showSignatoryLabels, 'showSignatoryLabels', DEFAULT_PRINT_SETTINGS.showSignatoryLabels),
    signatoryBottom: check.number(body.signatoryBottom, 'signatoryBottom', {
      min: 0,
      max: SIGNATORY_BOTTOM_MAX,
      integer: true,
      fallback: DEFAULT_PRINT_SETTINGS.signatoryBottom,
    }),
    showPositions: check.boolean(body.showPositions, 'showPositions', DEFAULT_PRINT_SETTINGS.showPositions),
    showHolidays: check.boolean(body.showHolidays, 'showHolidays', DEFAULT_PRINT_SETTINGS.showHolidays),
    paper: check.oneOf(body.paper, 'paper', PAPER_KEYS, { fallback: DEFAULT_PRINT_SETTINGS.paper }),
    // Every printed schedule ends with the approver's signature ("Approved by:"), so both are required.
    approverName: check.string(body.approverName, 'approverName', {
      required: true,
      max: 120,
      requiredMessage: "Enter the approver's name.",
    }),
    approverTitle: check.string(body.approverTitle, 'approverTitle', {
      required: true,
      max: 120,
      requiredMessage: "Enter the approver's position.",
    }),
    signatoryLabels: signatoryLabels(check, body.signatoryLabels),
    standingSignatories: await standingSignatories(check, body.standingSignatories),
    signatoryNameCase: check.oneOf(body.signatoryNameCase, 'signatoryNameCase', NAME_CASES, { fallback: DEFAULT_PRINT_SETTINGS.signatoryNameCase }),
    employeeNameCase: check.oneOf(body.employeeNameCase, 'employeeNameCase', NAME_CASES, { fallback: DEFAULT_PRINT_SETTINGS.employeeNameCase }),
    signatoryNameFormat: check.oneOf(body.signatoryNameFormat, 'signatoryNameFormat', NAME_FORMATS, { fallback: DEFAULT_PRINT_SETTINGS.signatoryNameFormat }),
    employeeNameFormat: check.oneOf(body.employeeNameFormat, 'employeeNameFormat', NAME_FORMATS, { fallback: DEFAULT_PRINT_SETTINGS.employeeNameFormat }),
  };
  check.done('Unable to save print settings.');
  return save('print', value);
}
