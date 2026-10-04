import * as api from '../api/attendance';
import { useResource } from './resourceStore';
import { attendanceDevicesStore, invalidate } from './stores';

const NO_DEVICES = { devices: [], server: { addresses: [], port: null } };

/** The fingerprint devices that have contacted the API, and where to point a new one. */
export function useAttendanceDevices() {
  return useResource(attendanceDevicesStore, NO_DEVICES);
}

/** Accept (or stop accepting) a device's punches. */
export async function setDeviceAllowed(id, allowed) {
  await api.updateAttendanceDevice(id, { allowed });
  await invalidate(attendanceDevicesStore);
}

/** Forget a device (its punches stay); if it calls again it reappears, not allowed. */
export async function removeAttendanceDevice(id) {
  await api.deleteAttendanceDevice(id);
  await invalidate(attendanceDevicesStore);
}
