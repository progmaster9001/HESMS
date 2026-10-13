import { apiClient } from './client';

const unwrap = (body) => body.data;
const devicePath = (id) => `/attendance/devices/${encodeURIComponent(id)}`;

/**
 * Biometric punches (fingerprint, face…): [{ id, employee: { id, idNo, name, idPicture } | null, pin, date, time,
 * type: 'in' | 'out', source, shiftCode, rangeStart, rangeEnd, lateMinutes, undertimeMinutes, live }].
 * Newest first, or with `after` (a punch id) the ones received after it, oldest first.
 */
export const getAttendance = (params = {}) => apiClient.get('/attendance', { params }).then(unwrap);

/**
 * Home › Duties today: per employee and shift day ('YYYY-MM-DD', at most 2 days), the first clock-in and
 * last clock-out - [{ employeeId, date, clockIn: { date, time, lateMinutes } | null, clockOut: { date, time } | null }].
 */
export const getClockTimes = ({ from, to }) => apiClient.get('/attendance/clock-times', { params: { from, to } }).then(unwrap);

/** { devices: [{ id, serialNumber, allowed, lastSeenAt, lastAddress }], server: { addresses, port } } */
export const getAttendanceDevices = () => apiClient.get('/attendance/devices').then(unwrap);
export const updateAttendanceDevice = (id, changes) => apiClient.put(devicePath(id), changes).then(unwrap);
export const deleteAttendanceDevice = (id) => apiClient.delete(devicePath(id));
/** Ask a device to send its punches between two dates ('YYYY-MM-DD') again; it gets the request when it next checks in. */
export const fetchFromDevice = (id, range) => apiClient.post(`${devicePath(id)}/fetch`, range).then(unwrap);

/**
 * The punches dated `from`…`to` ('YYYY-MM-DD') in the attendance software's database file
 * (att2000.mdb / att.accdb), taken in. Returns { found, added, alreadyHad, unmatched, people }.
 */
export const importAttendanceDatabase = (file, { from, to, password }) => {
  const form = new FormData();
  form.append('from', from);
  form.append('to', to);
  if (password) form.append('password', password);
  form.append('file', file, file.name);
  return apiClient.post('/attendance/import', form).then(unwrap);
};

/**
 * A shift's missing clock-in or clock-out recorded by hand, with a reason (Admins, or "Can fix
 * attendance"): { employeeId, shiftDate, type: 'in' | 'out', reason } plus either `punchId` (one of
 * their punches, e.g. past the allowed window, taken as it) or `date` + `time` ('HH:mm', a punch added).
 */
export const fixPunch = (fix) => apiClient.post('/attendance/fixes', fix).then(unwrap);
/** Undoes a fix: an added punch is removed, a taken one goes back to how it was. */
export const undoFix = (punchId) => apiClient.delete(`/attendance/fixes/${encodeURIComponent(punchId)}`);

/** { since: 'YYYY-MM-DD' | null }: the date of the first punch ever recorded (days before it aren't absences). */
export const getAttendanceTracking = () => apiClient.get('/attendance/tracking').then(unwrap);

/** User IDs that punched without matching an employee: [{ pin, count, firstAt, lastAt, devices }], most recent first. */
export const getUnmatchedPunches = () => apiClient.get('/attendance/unmatched').then(unwrap);
/** The 20 latest punches, matched or not, newest first (Settings › Biometric devices' log). */
export const getRecentPunches = () => apiClient.get('/attendance/recent').then(unwrap);
