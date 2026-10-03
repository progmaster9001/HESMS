import { useCallback, useState } from 'react';
import * as api from '../api/settings';
import { DEFAULT_BASE_LEAVE_CREDITS, DEFAULT_WORKING_DAY_THRESHOLD_PER_PERIOD } from '../constants/policy';
import { DEFAULT_PRINT_SETTINGS } from '../ScheduleTable/printUtilsProperties';
import { useResource } from './resourceStore';
import { brandingSettingsStore, invalidate, policySettingsStore, printSettingsStore } from './stores';

const DEFAULT_POLICY = {
  baseLeaveCredits: DEFAULT_BASE_LEAVE_CREDITS,
  workingDayThresholdPerPeriod: DEFAULT_WORKING_DAY_THRESHOLD_PER_PERIOD,
};
const DEFAULT_BRANDING = { logoImage: '', appName: '' };

/** Leave-credit and overtime policy: { baseLeaveCredits, workingDayThresholdPerPeriod }. */
export function usePolicySettings() {
  return useResource(policySettingsStore, DEFAULT_POLICY);
}

export async function updatePolicySettings(settings) {
  const saved = await api.updatePolicySettings(settings);
  await invalidate(policySettingsStore);
  return saved;
}

/**
 * Settings edited control-by-control (a slider, a toggle, an upload) rather than through a Save
 * button: the change shows immediately (optimistic) and is sent in the background. A failed save
 * reloads the server's copy and reports `saveError`.
 */
function useLiveSettings(store, save, defaults) {
  const resource = useResource(store, defaults);
  const [saveError, setSaveError] = useState(null);

  const update = useCallback(
    (patch) => {
      const next = { ...(store.getSnapshot().data ?? defaults), ...patch };
      store.setData(next);
      setSaveError(null);
      return save(next).catch((error) => {
        setSaveError(error);
        store.invalidate();
      });
    },
    [store, save, defaults]
  );

  return { ...resource, settings: resource.data, update, saveError };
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

/** What printed schedules look like: { settings, update(patch), reset() }. */
export function usePrintSettings() {
  const live = useLiveSettings(printSettingsStore, api.updatePrintSettings, DEFAULT_PRINT_SETTINGS);
  const { update } = live;
  const reset = useCallback(() => update(DEFAULT_PRINT_SETTINGS), [update]);
  return { ...live, reset };
}
