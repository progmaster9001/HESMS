import * as api from '../api/settings';
import {
  DEFAULT_ATTENDANCE_RULES,
  DEFAULT_ATTENDANCE_SNACKBAR_SECONDS,
  DEFAULT_BASE_LEAVE_CREDITS,
  DEFAULT_LICENSE_EXPIRY_WARNING_DAYS,
  DEFAULT_WORKING_DAY_THRESHOLD_PER_PERIOD,
} from '../constants/policy';
import { DEFAULT_PRINT_SETTINGS } from '../ScheduleTable/printUtilsProperties';
import { useResource } from './resourceStore';
import { brandingSettingsStore, invalidate, policySettingsStore, printSettingsStore } from './stores';

/*
 * Organisation-wide settings. Each page edits a local draft and commits it with an explicit Save
 * (the save functions below); nothing is sent while you're still editing.
 */

const DEFAULT_POLICY = {
  baseLeaveCredits: DEFAULT_BASE_LEAVE_CREDITS,
  workingDayThresholdPerPeriod: DEFAULT_WORKING_DAY_THRESHOLD_PER_PERIOD,
  licenseExpiryWarningDays: DEFAULT_LICENSE_EXPIRY_WARNING_DAYS,
  ...DEFAULT_ATTENDANCE_RULES,
  attendanceSnackbarSeconds: DEFAULT_ATTENDANCE_SNACKBAR_SECONDS,
};
const DEFAULT_BRANDING = { logoImage: '', appName: '' };

/** Leave-credit, overtime and license-reminder policy: { baseLeaveCredits, workingDayThresholdPerPeriod, licenseExpiryWarningDays }. */
export function usePolicySettings() {
  return useResource(policySettingsStore, DEFAULT_POLICY);
}

export async function updatePolicySettings(settings) {
  const saved = await api.updatePolicySettings(settings);
  await invalidate(policySettingsStore);
  return saved;
}

/** Sidebar/login branding: { settings: { logoImage, appName } }. Edited on the Settings page, saved with saveBrandingSettings(). */
export function useBrandingSettings() {
  const resource = useResource(brandingSettingsStore, DEFAULT_BRANDING);
  return { ...resource, settings: resource.data };
}

/** Saves the branding (Settings page's Save button); rejects with an ApiError on failure. */
export async function saveBrandingSettings(settings) {
  const saved = await api.updateBrandingSettings(settings);
  await invalidate(brandingSettingsStore);
  return saved;
}

/** What printed schedules look like: { settings: { headerImage, headerAlign, headerImageHeight, showTitle, paper } }. */
export function usePrintSettings() {
  const resource = useResource(printSettingsStore, DEFAULT_PRINT_SETTINGS);
  return { ...resource, settings: resource.data };
}

/** Saves the print settings (Print Settings page's Save button); rejects with an ApiError on failure. */
export async function savePrintSettings(settings) {
  const saved = await api.updatePrintSettings(settings);
  await invalidate(printSettingsStore);
  return saved;
}
