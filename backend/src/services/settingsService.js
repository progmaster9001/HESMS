import {
  DEFAULT_BRANDING,
  DEFAULT_POLICY,
  DEFAULT_PRINT_SETTINGS,
  HEADER_ALIGNS,
  MAX_INLINE_IMAGE_CHARS,
  PAPER_KEYS,
} from '../lib/domain.js';
import { Checker } from '../lib/validation.js';
import { Setting } from '../models/index.js';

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

export async function updateBranding(body) {
  const check = new Checker();
  const value = {
    logoImage: inlineImage(check, body.logoImage, 'logoImage'),
    appName: check.string(body.appName, 'appName', { max: 100 }),
  };
  check.done('Unable to save settings.');
  return save('branding', value);
}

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
    showSignatoryLabels: check.boolean(body.showSignatoryLabels, 'showSignatoryLabels', DEFAULT_PRINT_SETTINGS.showSignatoryLabels),
    paper: check.oneOf(body.paper, 'paper', PAPER_KEYS, { fallback: DEFAULT_PRINT_SETTINGS.paper }),
    // Every printed schedule ends with this signature, so both are required.
    approverName: check.string(body.approverName, 'approverName', {
      required: true,
      max: 120,
      requiredMessage: "Enter the third signatory's name.",
    }),
    approverTitle: check.string(body.approverTitle, 'approverTitle', {
      required: true,
      max: 120,
      requiredMessage: "Enter the third signatory's position.",
    }),
  };
  check.done('Unable to save print settings.');
  return save('print', value);
}
