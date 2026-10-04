import { apiClient } from './client';

const unwrap = (body) => body.data;
const devicePath = (id) => `/attendance/devices/${encodeURIComponent(id)}`;

/**
 * Fingerprint punches: [{ id, employee: { id, idNo, name, idPicture } | null, pin, date, time,
 * type: 'in' | 'out', source, shiftCode, rangeStart, rangeEnd, lateMinutes, undertimeMinutes, live }].
 * Newest first, or with `after` (a punch id) the ones received after it, oldest first.
 */
export const getAttendance = (params = {}) => apiClient.get('/attendance', { params }).then(unwrap);

/** { devices: [{ id, serialNumber, allowed, lastSeenAt, lastAddress }], server: { addresses, port } } */
export const getAttendanceDevices = () => apiClient.get('/attendance/devices').then(unwrap);
export const updateAttendanceDevice = (id, changes) => apiClient.put(devicePath(id), changes).then(unwrap);
export const deleteAttendanceDevice = (id) => apiClient.delete(devicePath(id));
/** Ask a device to send its punches between two dates ('YYYY-MM-DD') again; it gets the request when it next checks in. */
export const fetchFromDevice = (id, range) => apiClient.post(`${devicePath(id)}/fetch`, range).then(unwrap);

/** { since: 'YYYY-MM-DD' | null }: the date of the first punch ever recorded (days before it aren't absences). */
export const getAttendanceTracking = () => apiClient.get('/attendance/tracking').then(unwrap);

/** User IDs that punched without matching an employee: [{ pin, count, firstAt, lastAt, devices }], most recent first. */
export const getUnmatchedPunches = () => apiClient.get('/attendance/unmatched').then(unwrap);
