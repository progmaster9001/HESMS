import { useEffect, useState } from 'react';
import * as api from '../api/attendance';
import { useResource } from './resourceStore';
import { onLiveChange } from './useLiveUpdates';
import { attendanceDevicesStore, invalidate, recentPunchesStore, unmatchedPunchesStore } from './stores';

const NO_DEVICES = { devices: [], server: { addresses: [], port: null } };

/** The biometric devices that have contacted the API, and where to point a new one. */
export function useAttendanceDevices() {
  return useResource(attendanceDevicesStore, NO_DEVICES);
}

/** User IDs whose punches matched no employee: [{ pin, count, firstAt, lastAt, devices }]. */
export function useUnmatchedPunches() {
  return useResource(unmatchedPunchesStore, []);
}

/** The 20 latest punches, newest first: [{ id, pin, employee: { idNo, name } | null, deviceSerial, deviceName, date, time, type, source, verifyMode }]. */
export function useRecentPunches() {
  return useResource(recentPunchesStore, []);
}

/** Connect to a device (receive its scans live from now on) or disconnect from it. */
export async function setDeviceAllowed(id, allowed) {
  await api.updateAttendanceDevice(id, { allowed });
  await invalidate(attendanceDevicesStore);
}

/** Its name here ('' = the one the device gives itself). */
export async function renameAttendanceDevice(id, name) {
  await api.updateAttendanceDevice(id, { name });
  await invalidate(attendanceDevicesStore);
}

/** Download data: ask a connected device for its punches on `{ from, to }` ('YYYY-MM-DD'). Returns the device, with the request in its `commands`. */
export async function fetchFromDevice(id, range) {
  const device = await api.fetchFromDevice(id, range);
  await invalidate(attendanceDevicesStore);
  return device;
}

/**
 * While `active`, refreshes the device list every `ms` — for a dialog waiting on a device (a
 * check-in, a download's progress), on top of the live updates, in case one is missed.
 */
export function useDevicesPolling(active, ms = 2000) {
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => invalidate(attendanceDevicesStore), ms);
    return () => clearInterval(timer);
  }, [active, ms]);
}

/** Import from the attendance software's database: see api.importAttendanceDatabase. */
export async function importAttendanceDatabase(file, range) {
  const result = await api.importAttendanceDatabase(file, range);
  await invalidate(unmatchedPunchesStore);
  return result;
}

/** Forget a device (its punches stay); if it calls again it reappears, not allowed. */
export async function removeAttendanceDevice(id) {
  await api.deleteAttendanceDevice(id);
  await invalidate(attendanceDevicesStore);
}

/**
 * One employee's punches between two dates ('YYYY-MM-DD', inclusive), their latest punch of all
 * (`last`, whenever it was — null if they have none), and since when punches are recorded at all,
 * refetched when new punches arrive (the live-update stream's 'attendance'):
 *   { status: 'loading' | 'ready' | 'error', punches, last, since, error }
 */
export function useEmployeeAttendance(employeeId, from, to) {
  const [state, setState] = useState({ key: null, status: 'loading', punches: [], last: null, since: null, error: null });
  const [version, setVersion] = useState(0); // bumped by `reload` (after a fix)
  const key = `${employeeId}|${from}|${to}`;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      Promise.all([
        api.getAttendance({ employeeId, from, to, limit: 1000 }),
        // Newest first: their latest punch, however long ago.
        api.getAttendance({ employeeId, limit: 1 }),
        api.getAttendanceTracking(),
      ])
        .then(([punches, [last = null], tracking]) => {
          if (!cancelled) setState({ key, status: 'ready', punches, last, since: tracking.since, error: null });
        })
        .catch((error) => {
          if (!cancelled) setState((current) => ({ ...current, key, status: current.key === key ? current.status : 'error', error }));
        });
    load();
    const unsubscribe = onLiveChange((resources) => {
      if (!resources || resources.includes('attendance')) load();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [employeeId, from, to, key, version]);

  const reload = () => setVersion((v) => v + 1);
  // Until this range has loaded, it's loading (not the previous range's data).
  return state.key === key ? { ...state, reload } : { status: 'loading', punches: [], last: null, since: null, error: null, reload };
}
