import { useEffect } from 'react';
import { CLIENT_ID } from '../api/client';
import { openChangeStream } from '../api/events';
import {
  accessMatrixStore,
  attendanceDevicesStore,
  unmatchedPunchesStore,
  recentPunchesStore,
  brandingSettingsStore,
  departmentsStore,
  employeeDirectoryStore,
  holidaysStore,
  invalidate,
  policySettingsStore,
  positionsStore,
  presetsStore,
  printSettingsStore,
  rolesStore,
  salaryClassificationsStore,
  schedulesStore,
  sessionStore,
  shiftCodesStore,
  shiftsStore,
  statusesStore,
  usersStore,
} from './stores';

/**
 * Which caches each server resource name refreshes. Employees also drives the paginated list
 * and single-employee pages (they follow the directory store's revision); a change to users
 * refreshes the session too, so someone whose role or account changed elsewhere sees it at once.
 */
const STORES_BY_RESOURCE = {
  employees: [employeeDirectoryStore],
  departments: [departmentsStore],
  positions: [positionsStore],
  salaryClassifications: [salaryClassificationsStore],
  statuses: [statusesStore],
  shiftCodes: [shiftCodesStore],
  schedules: [schedulesStore],
  shifts: [shiftsStore],
  presets: [presetsStore],
  holidays: [holidaysStore],
  users: [usersStore, sessionStore],
  roles: [rolesStore],
  accessMatrix: [accessMatrixStore],
  policy: [policySettingsStore],
  branding: [brandingSettingsStore],
  print: [printSettingsStore],
  attendanceDevices: [attendanceDevicesStore],
  attendance: [unmatchedPunchesStore, recentPunchesStore],
};

const ALL_STORES = [...new Set(Object.values(STORES_BY_RESOURCE).flat())];

/**
 * For changes that aren't a cached store — new biometric punches ('attendance') — a component
 * can listen to the same stream: `listener(resources)` runs on every change notice, with
 * `resources` null after a reconnect (anything may have changed meanwhile).
 *
 *   useEffect(() => onLiveChange((resources) => { if (!resources || resources.includes('attendance')) … }), []);
 */
const changeListeners = new Set();
export function onLiveChange(listener) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}
const notifyListeners = (resources) => changeListeners.forEach((listener) => listener(resources));

/**
 * Keeps this tab in step with changes made anywhere else (another device, another tab): listens
 * to the API's change stream and refetches exactly the data that changed — what's on screen
 * updates in place, nothing else reloads. Changes this tab made itself are skipped (it already
 * refetched). If the connection drops (a phone sleeping, Wi-Fi blip), the browser reconnects on
 * its own, and everything is refreshed once to catch up on what was missed meanwhile.
 *
 * Unsaved work is never overwritten: forms keep their own drafts, and the schedule table only
 * takes in other people's shift changes while it has no unsaved edits (see useSchedule.js).
 */
export function useLiveUpdates(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;
    const source = openChangeStream();
    let missedSome = false;

    source.addEventListener('change', (event) => {
      let change;
      try {
        change = JSON.parse(event.data);
      } catch {
        return;
      }
      if (change.by === CLIENT_ID) return;
      notifyListeners(change.resources ?? []);
      const stores = new Set((change.resources ?? []).flatMap((name) => STORES_BY_RESOURCE[name] ?? []));
      invalidate(...stores);
    });
    source.addEventListener('open', () => {
      if (missedSome) {
        invalidate(...ALL_STORES);
        notifyListeners(null);
      }
      missedSome = false;
    });
    source.addEventListener('error', () => {
      missedSome = true;
    });

    return () => source.close();
  }, [enabled]);
}
