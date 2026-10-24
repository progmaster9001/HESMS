import os from 'node:os';
import { ADMIN_ROLE } from '../lib/domain.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';
import { Checker, isObjectId, isValidDate, toObjectId } from '../lib/validation.js';
import { AttendanceDevice, AttendanceLog, Department, Employee, Shift, ShiftCode } from '../models/index.js';
import { findByIdOr404 } from './common.js';
import { getSettings } from './settingsService.js';

/**
 * Attendance from biometric devices (fingerprint, face): storing the punches they send (routes/deviceRoutes.js),
 * telling a clock-in from a clock-out, and the devices allowed to send them.
 */

/** A punch counts as "live" (announced on screen) if it arrives within this long of being made. */
export const LIVE_MINUTES = 15;
const MAX_LINES = 5000; // per upload; a device sends its backlog in batches

const DAY = 24 * 60;
const toMinutes = (hhmm) => {
  const [h, m, s = 0] = hhmm.split(':').map(Number);
  return h * 60 + m + s / 60;
};
const addDays = (dateKey, days) => {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/* ---------- devices ---------- */

/** A device that hasn't been in touch for this long is shown as having no signal (they poll every ~10 s). */
export const ONLINE_MS = 2 * 60_000;

/**
 * Connected (switched on, `allowed`) and has checked in since — what Download data needs, besides
 * having been in touch within ONLINE_MS.
 */
export const isConfirmed = (device) =>
  Boolean(device.allowed && device.connectedAt && device.lastSeenAt && device.lastSeenAt >= device.connectedAt);

/**
 * The device with this serial number, created (not connected yet) on its first contact. `created`
 * says whether it was just added; `confirmed`, whether this is its first check-in since being
 * connected (Configuration's Connect dialog waits for that). Its last-contact time is otherwise
 * refreshed at most every 30 seconds — devices poll every few seconds.
 */
export async function touchDevice(serialNumber, rawAddress) {
  const now = new Date();
  const address = String(rawAddress ?? '').replace(/^::ffff:/, ''); // an IPv4 address as Node reports it on a dual-stack socket
  const existing = await AttendanceDevice.findOne({ serialNumber });
  if (existing) {
    const confirming = existing.allowed && existing.connectedAt && !isConfirmed(existing);
    if (confirming || !existing.lastSeenAt || now - existing.lastSeenAt > 30_000 || existing.lastAddress !== address) {
      existing.lastSeenAt = now;
      existing.lastAddress = address;
      await existing.save();
    }
    return { device: existing, created: false, confirmed: Boolean(confirming) };
  }
  try {
    const device = await AttendanceDevice.create({ serialNumber, lastSeenAt: now, lastAddress: address });
    logger.info(`Attendance device ${serialNumber} (${address}) made contact; connect it on Settings › Biometric devices.`);
    return { device, created: true, confirmed: false };
  } catch (error) {
    if (error?.code !== 11000) throw error; // two first requests at once: the other one created it
    return { device: await AttendanceDevice.findOne({ serialNumber }), created: false, confirmed: false };
  }
}

/** This computer's network addresses, so Configuration can say what to type into the device. */
function serverAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

export async function listDevices(port) {
  const devices = await AttendanceDevice.find().sort({ createdAt: 1 });
  return { devices, server: { addresses: serverAddresses(), port } };
}

/**
 * Connect (`{ allowed: true }`) or disconnect (`false`). Connecting is for live scans: from now on,
 * each punch is received as it's made. Punches the device made before — its stored backlog, which
 * it sends on connecting — aren't taken in (see acceptedPunches); Download data is for those.
 */
export async function updateDevice(id, body) {
  const device = await findByIdOr404(AttendanceDevice, id, 'Attendance device');
  const renaming = body?.name !== undefined;
  if (!renaming && typeof body?.allowed !== 'boolean') throw badRequest('Send { allowed: true | false } or { name }.', { allowed: 'Must be true or false.' });
  if (body.allowed !== undefined && typeof body.allowed !== 'boolean') throw badRequest('Unable to save the device.', { allowed: 'Must be true or false.' });
  if (renaming) {
    // Its name here (Rename): '' goes back to the name the device gives itself.
    const check = new Checker();
    device.name = check.string(body.name, 'name', { max: 60 });
    check.done('Unable to rename the device.');
  }
  if (typeof body.allowed === 'boolean') {
    if (body.allowed && !device.allowed) device.connectedAt = new Date();
    if (!body.allowed) device.connectedAt = null;
    device.allowed = body.allowed;
  }
  return device.save();
}

/** What a device is called: its name here, else the one it gives itself, else its serial number. */
export const deviceLabel = (device) => device?.name || device?.reportedName || device?.serialNumber || '';

/**
 * The Device Name in what a device sends about itself — its options upload ("~DeviceName=…,MAC=…")
 * or its answer to INFO (a line "~DeviceName=…") — or ''.
 */
export function readDeviceName(text) {
  const match = String(text ?? '').match(/(?:^|[\s,&~])~?DeviceName=([^,\r\n&]*)/i);
  return match ? match[1].trim().slice(0, 60) : '';
}

/** Keeps the name the device gives itself (when `text` has one). Returns whether it changed. */
export async function noteDeviceName(device, text) {
  const name = readDeviceName(text);
  if (!name || name === device.reportedName) return false;
  device.reportedName = name;
  await device.save();
  return true;
}

export async function deleteDevice(id) {
  const device = await findByIdOr404(AttendanceDevice, id, 'Attendance device');
  await device.deleteOne(); // its punches stay
}

/* ---------- Download data: asking a device for its punches over a date range ---------- */

const MAX_COMMANDS = 20; // kept per device (the latest)
/** Punches made up to this long before connecting still count as live (a scan made while connecting). */
const CONNECT_MARGIN_MS = 10 * 60_000;
/** A download's date range takes in the device's uploads for this long after it's handed over. */
const DOWNLOAD_WINDOW_MS = 15 * 60_000;

/** ADMS: "send me your attendance log between these two times" (through the usual ATTLOG upload). */
const attlogQuery = (from, to) => `DATA QUERY ATTLOG StartTime=${from}\tEndTime=${to}`;

function queueCommand(device, kind, command, extra = {}) {
  const cmdId = device.nextCmdId;
  device.nextCmdId += 1;
  device.commands.push({ cmdId, kind, command, ...extra });
  if (device.commands.length > MAX_COMMANDS) device.commands.splice(0, device.commands.length - MAX_COMMANDS);
}

/**
 * Settings › Biometric devices › Download data: asks the device to send its punches between two dates (`{ from,
 * to }`, 'YYYY-MM-DD', inclusive) — what happened before it was connected, or while it was
 * disconnected. It must be connected and in touch. Firmware that knows the date-range query answers
 * it; for older firmware the device's bookmark is cleared too and it's told to CHECK, which makes it
 * send everything it still has (only the range is taken in). Either way the punches arrive as normal
 * uploads; ones already here are skipped. The device gets the request when it next checks in (every
 * few seconds), and the command counts what arrives (`received`, `added`) for the dialog to show.
 */
export async function requestFetch(id, body, now = new Date()) {
  const device = await findByIdOr404(AttendanceDevice, id, 'Attendance device');
  const check = new Checker();
  const from = check.date(body?.from, 'from', { required: true, requiredMessage: 'Choose the first day.' });
  const to = check.date(body?.to, 'to', { required: true, requiredMessage: 'Choose the last day.' });
  if (from && to && from > to) check.error('to', 'Must be on or after the first day.');
  if (!isConfirmed(device)) check.error('device', 'Connect to the device first.');
  else if (now - device.lastSeenAt > ONLINE_MS) check.error('device', 'The device hasn’t been in touch for a while. Check that it’s on and connected to the network.');
  check.done('Unable to download from the device.');

  const start = `${from} 00:00:00`;
  const end = `${to} 23:59:59`;
  device.attlogStamp = '';
  queueCommand(device, 'fetch', attlogQuery(start, end), { from: start, to: end });
  queueCommand(device, 'check', 'CHECK');
  return device.save();
}

/** The downloads whose uploads are still coming in: handed over to the device recently. */
const activeDownloads = (device, now) =>
  device.commands.filter((c) => c.kind === 'fetch' && c.sentAt && now - c.sentAt <= DOWNLOAD_WINDOW_MS);

/** Whether `punch` ('YYYY-MM-DD', 'HH:mm:ss') falls in a download's range. */
const inRange = (command, punch) => {
  const at = `${punch.date} ${punch.time}`;
  return at >= command.from && at <= command.to;
};

/**
 * Which of an upload's punches are taken in: the live ones (made since the device was connected,
 * less a margin) and the ones inside a download's range. Anything else is the device's backlog from
 * before it was connected: acknowledged, but not stored — Download data is for those.
 */
export function acceptedPunches(device, punches, now = new Date()) {
  const liveFrom = device.connectedAt ? device.connectedAt.getTime() - CONNECT_MARGIN_MS : -Infinity;
  const downloads = activeDownloads(device, now);
  return punches.filter(
    (p) => new Date(`${p.date}T${p.time}`).getTime() >= liveFrom || downloads.some((c) => inRange(c, p))
  );
}

/**
 * After an upload: counts its punches toward the downloads they answer — `received` (in the range)
 * and `added` (new here) — so the Download data dialog can show progress. Returns whether any did.
 */
export function countDownloaded(device, punches, inserted, now = new Date()) {
  let counted = false;
  for (const command of activeDownloads(device, now)) {
    const received = punches.filter((p) => inRange(command, p)).length;
    if (received === 0) continue;
    command.received = (command.received ?? 0) + received;
    command.added = (command.added ?? 0) + inserted.filter((p) => inRange(command, p)).length;
    command.lastDataAt = now;
    counted = true;
  }
  return counted;
}

/** GET /iclock/getrequest: the queued commands as "C:<id>:<command>" lines (now marked sent), or null. */
export async function takeCommands(device, now = new Date()) {
  // A connected device that hasn't said its name is asked once (INFO; its answer has ~DeviceName).
  if (device.allowed && !device.reportedName && !device.commands.some((c) => c.kind === 'info')) queueCommand(device, 'info', 'INFO');
  const queued = device.commands.filter((c) => c.status === 'queued');
  if (queued.length === 0) return null;
  for (const c of queued) {
    c.status = 'sent';
    c.sentAt = now;
  }
  await device.save();
  return `${queued.map((c) => `C:${c.cmdId}:${c.command}`).join('\n')}\n`;
}

/**
 * POST /iclock/devicecmd: the device's results, one per line — "ID=1&Return=0&CMD=DATA" (Return 0
 * or more = done, below 0 = it couldn't). Returns how many of our commands they answered.
 */
export async function recordCommandResults(device, body, now = new Date()) {
  let answered = 0;
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const params = new URLSearchParams(line.trim());
    const command = device.commands.find((c) => c.cmdId === Number(params.get('ID')));
    if (!command) continue;
    const code = Number.parseInt(params.get('Return') ?? '', 10);
    command.returnCode = Number.isNaN(code) ? null : code;
    command.status = !Number.isNaN(code) && code < 0 ? 'failed' : 'done';
    command.doneAt = now;
    answered += 1;
  }
  if (answered > 0) await device.save();
  return answered;
}

/* ---------- matching a User ID to an employee ---------- */

/**
 * device User ID → employee. The User ID is the employee's ID number: the same text ("E-002"), or
 * — since devices usually only take digits — the same number ("2" or "002" for "E-002"), as long
 * as only one employee has that number.
 */
async function employeeMatcher() {
  const employees = await Employee.find({}, { idNo: 1, shiftCodeIds: 1, shiftRanges: 1, departmentId: 1, dateHired: 1 }).lean();
  // Their department and the main department it's under: whose times of a code are theirs.
  const parentOf = new Map((await Department.find({}, { parentId: 1 }).lean()).map((d) => [String(d._id), d.parentId ? String(d.parentId) : null]));
  for (const e of employees) {
    const own = e.departmentId ? String(e.departmentId) : null;
    e.departmentChain = [own, own ? parentOf.get(own) : null].filter(Boolean);
  }
  const byText = new Map();
  const byNumber = new Map();
  for (const e of employees) {
    const text = String(e.idNo ?? '').trim().toUpperCase();
    if (text) byText.set(text, e);
    const digits = text.replace(/\D/g, '');
    if (digits) {
      const key = String(Number(digits));
      byNumber.set(key, byNumber.has(key) ? null : e); // null: ambiguous
    }
  }
  return (pin) => {
    const text = pin.trim().toUpperCase();
    if (byText.has(text)) return byText.get(text);
    return /^\d+$/.test(text) ? (byNumber.get(String(Number(text))) ?? null) : null;
  };
}

/* ---------- clock-in or clock-out ---------- */

/** The device's In/Out key: check-in, break-in and overtime-in are ins; the rest outs. */
const deviceType = (status) => ([1, 2, 5].includes(status) ? 'out' : 'in');

/**
 * How a punch at `date` `time` reads for `employee`, from their scheduled shifts the day before,
 * that day and the day after (night shifts cross midnight) and the Configuration rules:
 *
 *   - each of their time ranges of a scheduled code is a candidate (if they have none picked, the
 *     code's ranges for their department — `employee.departmentChain` — or all of them when none are);
 *   - a punch from `clockInWindowMinutes` before the start up to the range's midpoint is a
 *     clock-in, after the midpoint up to `clockOutWindowMinutes` past the end a clock-out;
 *   - when several ranges qualify, the one whose start (for a clock-in) or end (clock-out) is
 *     nearest wins;
 *   - late = clocked in more than `lateGraceMinutes` after the start (counted from the start),
 *     undertime = clocked out more than `undertimeGraceMinutes` before the end.
 *
 * No scheduled range fits (no shift, a day off, outside the windows): the device's In/Out key.
 */
export function classifyPunch({ date, time, deviceStatus, employee, shifts, codesByCode, policy }) {
  const p = toMinutes(time);
  let best = null;
  for (const shift of shifts) {
    const code = codesByCode.get(shift.code.toUpperCase());
    if (!code?.ranges?.length) continue;
    const offset = shift.date < date ? -DAY : shift.date > date ? DAY : 0;
    const theirs = (employee?.shiftRanges ?? [])
      .filter((r) => String(r.shiftCodeId) === String(code._id))
      .map((r) => r.rangeId);
    const ranges = code.ranges.filter((r) => theirs.includes(r.id));
    const chain = employee?.departmentChain ?? [];
    const forDepartment = code.ranges.filter((r) => !r.departmentIds?.length || r.departmentIds.some((id) => chain.includes(String(id))));
    for (const range of ranges.length ? ranges : forDepartment.length ? forDepartment : code.ranges) {
      const start = offset + toMinutes(range.start);
      let end = offset + toMinutes(range.end);
      if (end <= start) end += DAY;
      const middle = (start + end) / 2;
      let candidate = null;
      if (p >= start - policy.clockInWindowMinutes && p <= middle) candidate = { type: 'in', distance: Math.abs(p - start) };
      else if (p > middle && p <= end + policy.clockOutWindowMinutes) candidate = { type: 'out', distance: Math.abs(p - end) };
      if (candidate && (!best || candidate.distance < best.distance)) best = { ...candidate, shift, range, start, end };
    }
  }

  if (!best) return { type: deviceType(deviceStatus), source: 'device' };
  const late = best.type === 'in' && p - best.start > policy.lateGraceMinutes ? Math.floor(p - best.start) : 0;
  const under = best.type === 'out' && best.end - p > policy.undertimeGraceMinutes ? Math.ceil(best.end - p) : 0;
  return {
    type: best.type,
    source: 'schedule',
    shiftDate: best.shift.date,
    shiftCode: best.shift.code,
    rangeId: best.range.id,
    rangeStart: best.range.start,
    rangeEnd: best.range.end,
    lateMinutes: late,
    undertimeMinutes: under,
  };
}

/* ---------- storing punches ---------- */

const PUNCH_TIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/;

/**
 * An ATTLOG upload's lines — "PIN<TAB>YYYY-MM-DD HH:mm:ss<TAB>status<TAB>verify<TAB>…" — as
 * punches; anything else is skipped.
 */
export function parseAttendanceLines(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .slice(0, MAX_LINES)
    .flatMap((line) => {
      const [pin, when, status, verify] = line.split('\t').map((s) => s.trim());
      const match = PUNCH_TIME.exec(when ?? '');
      if (!pin || pin.length > 32 || !match || !isValidDate(match[1])) return [];
      const [h, m, s] = match[2].split(':').map(Number);
      if (h > 23 || m > 59 || s > 59) return [];
      return [{ pin, date: match[1], time: match[2], deviceStatus: Number(status) || 0, verifyMode: Number(verify) || 0 }];
    });
}

/** What a reading leaves unset when it comes from the device's key (no shift matched). */
const NO_SHIFT = { shiftDate: '', shiftCode: '', rangeId: '', rangeStart: '', rangeEnd: '', lateMinutes: 0, undertimeMinutes: 0 };

/**
 * classifyPunch for many punches at once — each `{ date, time, deviceStatus, employee }` (employee
 * null when nobody matched) — with everyone's scheduled shifts around those dates fetched in one
 * query. Returns one complete reading per punch, in order.
 */
async function readAgainstSchedules(matched) {
  const [policy, codes] = await Promise.all([getSettings('policy'), ShiftCode.find({}, { code: 1, ranges: 1 }).lean()]);
  const codesByCode = new Map(codes.map((c) => [c.code.toUpperCase(), c]));

  const employeeIds = [...new Set(matched.filter((p) => p.employee).map((p) => String(p.employee._id)))];
  const dates = [...new Set(matched.flatMap((p) => [addDays(p.date, -1), p.date, addDays(p.date, 1)]))];
  const shifts = employeeIds.length
    ? await Shift.find({ employeeId: { $in: employeeIds.map(toObjectId) }, date: { $in: dates } }, { employeeId: 1, date: 1, code: 1 }).lean()
    : [];
  const shiftsOf = (employeeId, date) => {
    const around = new Set([addDays(date, -1), date, addDays(date, 1)]);
    return shifts.filter((s) => String(s.employeeId) === employeeId && around.has(s.date));
  };

  return matched.map((p) => ({
    ...NO_SHIFT,
    ...classifyPunch({
      date: p.date,
      time: p.time,
      deviceStatus: p.deviceStatus,
      employee: p.employee,
      shifts: p.employee ? shiftsOf(String(p.employee._id), p.date) : [],
      codesByCode,
      policy,
    }),
  }));
}

/**
 * Stores the punches a device sent, each read as a clock-in or clock-out for its employee.
 * Punches already stored (devices resend) are skipped. Returns how many were new, how many of
 * those are live (just punched, worth announcing), and the new ones themselves. `announce: false`
 * (an import from the attendance software's database) never marks any as live.
 */
export async function recordPunches(deviceSerial, punches, now = new Date(), { announce = true } = {}) {
  if (punches.length === 0) return { stored: 0, live: 0, inserted: [] };
  const matchEmployee = await employeeMatcher();
  const matched = punches.map((p) => ({ ...p, employee: matchEmployee(p.pin) }));
  const readings = await readAgainstSchedules(matched);

  const docs = matched.map(({ employee, ...p }, i) => {
    const punchedAt = new Date(`${p.date}T${p.time}`); // the device's local time = this computer's
    return {
      deviceSerial,
      ...p,
      punchedAt,
      employeeId: employee?._id ?? null,
      ...readings[i],
      live: announce && Math.abs(now - punchedAt) <= LIVE_MINUTES * 60_000,
    };
  });

  let inserted = [];
  try {
    inserted = await AttendanceLog.insertMany(docs, { ordered: false });
  } catch (error) {
    if (!error?.writeErrors && error?.code !== 11000) throw error;
    inserted = error.insertedDocs ?? [];
    // Only duplicates (already received) are expected here.
    const other = (error.writeErrors ?? []).find((e) => (e.code ?? e.err?.code) !== 11000);
    if (other) throw error;
  }
  return { stored: inserted.length, live: inserted.filter((d) => d.live).length, inserted };
}

/* ---------- punches nobody matched ---------- */

/**
 * Attaches punches that arrived while nobody had their User ID — a new hire enrolled on the device
 * before being added here, or an ID number changed by mistake and then put back — to the employee
 * who has it now, each read against that employee's schedule like a new punch. Run after an
 * employee is added or edited. Only unattached punches are touched (a punch never moves from one
 * employee to another), and none dated before the employee's date hired. Returns how many.
 */
export async function attachUnmatchedPunches() {
  const pins = await AttendanceLog.distinct('pin', { employeeId: null });
  if (pins.length === 0) return 0;
  const matchEmployee = await employeeMatcher();
  const owners = new Map(pins.map((pin) => [pin, matchEmployee(pin)]).filter(([, employee]) => employee));
  if (owners.size === 0) return 0;

  const logs = await AttendanceLog.find(
    { employeeId: null, pin: { $in: [...owners.keys()] } },
    { pin: 1, date: 1, time: 1, deviceStatus: 1 }
  ).lean();
  const matched = logs
    .map((log) => ({ ...log, employee: owners.get(log.pin) }))
    .filter((p) => !p.employee.dateHired || p.date >= p.employee.dateHired);
  if (matched.length === 0) return 0;

  const readings = await readAgainstSchedules(matched);
  await AttendanceLog.bulkWrite(
    matched.map((p, i) => ({
      updateOne: { filter: { _id: p._id, employeeId: null }, update: { $set: { employeeId: p.employee._id, ...readings[i] } } },
    }))
  );
  logger.info(`Attendance: ${matched.length} earlier punch${matched.length === 1 ? '' : 'es'} attached to employees who now have their User IDs.`);
  return matched.length;
}

/**
 * The User IDs that have punched without matching any employee, most recent first:
 * [{ pin, count, firstAt, lastAt, devices }] — for Configuration, so a missing employee (or a
 * wrong ID number) is noticed.
 */
export async function listUnmatched() {
  const groups = await AttendanceLog.aggregate([
    { $match: { employeeId: null } },
    {
      $group: {
        _id: '$pin',
        count: { $sum: 1 },
        firstAt: { $min: '$punchedAt' },
        lastAt: { $max: '$punchedAt' },
        devices: { $addToSet: '$deviceSerial' },
      },
    },
    { $sort: { lastAt: -1 } },
    { $limit: 200 },
  ]);
  return groups.map(({ _id, ...g }) => ({ pin: _id, ...g }));
}

/**
 * GET /attendance/recent - the latest punches received from the devices, newest first (Settings ›
 * Biometric devices' log): matched to an employee or not. `scope` keeps a user limited to some
 * departments to their employees' punches (and the unmatched ones, which belong to no one yet).
 *
 *   [{ id, pin, employee: { idNo, name } | null, deviceSerial, date, time, punchedAt, receivedAt, type, source, verifyMode }]
 */
export async function listRecentPunches(scope, limit = 20) {
  const filter = {};
  if (scope) {
    const inScope = await Employee.find({ departmentId: { $in: [...scope].map(toObjectId) } }, { _id: 1 }).lean();
    filter.$or = [{ employeeId: null }, { employeeId: { $in: inScope.map((e) => e._id) } }];
  }
  const logs = await AttendanceLog.find(filter, { pin: 1, employeeId: 1, deviceSerial: 1, date: 1, time: 1, punchedAt: 1, createdAt: 1, type: 1, source: 1, verifyMode: 1 })
    .sort({ punchedAt: -1, _id: -1 })
    .limit(limit)
    .lean();
  const people = await Employee.find(
    { _id: { $in: [...new Set(logs.filter((l) => l.employeeId).map((l) => String(l.employeeId)))].map(toObjectId) } },
    { idNo: 1, name: 1 }
  ).lean();
  const personOf = new Map(people.map((p) => [String(p._id), p]));
  const devices = await AttendanceDevice.find({ serialNumber: { $in: [...new Set(logs.map((l) => l.deviceSerial))] } }, { serialNumber: 1, name: 1, reportedName: 1 }).lean();
  const labelOf = new Map(devices.map((d) => [d.serialNumber, deviceLabel(d)]));
  return logs.map((log) => {
    const person = log.employeeId ? personOf.get(String(log.employeeId)) : null;
    return {
      id: String(log._id),
      pin: log.pin,
      employee: person ? { idNo: person.idNo, name: person.name } : null,
      deviceSerial: log.deviceSerial,
      deviceName: labelOf.get(log.deviceSerial) ?? log.deviceSerial, // 'manual' for a fix by hand
      date: log.date,
      time: log.time,
      punchedAt: log.punchedAt,
      receivedAt: log.createdAt,
      type: log.type,
      source: log.source,
      verifyMode: log.verifyMode ?? 0,
    };
  });
}

/* ---------- reading ---------- */

const MAX_LIST = 1000;

/**
 * Since when punches are recorded: the date of the first one ever received (null before any).
 * Days before it aren't counted as absences — there was no device yet.
 */
export async function trackingSince() {
  const first = await AttendanceLog.findOne({}, { date: 1 }).sort({ punchedAt: 1 }).lean();
  return { since: first?.date ?? null };
}

/**
 * Punches, newest first — or, with `after` (a punch id), the ones received after it, oldest
 * first (how open apps pick up new ones to announce). Optional `from` / `to` ('YYYY-MM-DD') and
 * `employeeId`; `limit` up to 1000. Department-limited users only see their departments' employees.
 */
/**
 * GET /attendance/clock-times?from=YYYY-MM-DD&to=YYYY-MM-DD (at most 2 days, e.g. yesterday and
 * today — a night shift from yesterday is still on duty this morning). Per employee and shift day:
 * the first clock-in and the last clock-out, as 'HH:mm' with the date each was punched, and how
 * late the clock-in was. A punch counts for the day of the shift it was matched to (a fix's own
 * shift day first); one the device's In/Out key decided, for the day it was punched. Only
 * employees in `scope`.
 *
 *   [{ employeeId, date, clockIn: { date, time, lateMinutes } | null, clockOut: { date, time } | null }]
 */
export async function clockTimes(query, scope) {
  const from = query.from;
  const to = query.to ?? query.from;
  if (!isValidDate(from) || !isValidDate(to) || to < from) throw badRequest('`from` and `to` must be dates (YYYY-MM-DD), `to` not before `from`.');
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (span > 1) throw badRequest('At most 2 days at a time.');

  const days = { $gte: from, $lte: to };
  const filter = {
    employeeId: { $ne: null },
    $or: [{ 'override.shiftDate': days }, { shiftDate: days }, { shiftDate: '', date: days }],
  };
  if (scope) {
    const inScope = await Employee.find({ departmentId: { $in: [...scope].map(toObjectId) } }, { _id: 1 }).lean();
    filter.employeeId = { $in: inScope.map((e) => e._id) };
  }
  const logs = await AttendanceLog.find(filter, { employeeId: 1, type: 1, date: 1, time: 1, punchedAt: 1, shiftDate: 1, lateMinutes: 1, override: 1 })
    .sort({ punchedAt: 1 })
    .lean();

  const byShift = new Map();
  for (const log of logs) {
    const day = log.override?.shiftDate || log.shiftDate || log.date;
    if (day < from || day > to) continue;
    const key = `${log.employeeId}|${day}`;
    const entry = byShift.get(key) ?? { employeeId: String(log.employeeId), date: day, clockIn: null, clockOut: null };
    const at = { date: log.date, time: log.time.slice(0, 5) };
    if (log.type === 'in' && !entry.clockIn) entry.clockIn = { ...at, lateMinutes: log.lateMinutes ?? 0 }; // the first
    if (log.type === 'out') entry.clockOut = at; // the last (sorted by time)
    byShift.set(key, entry);
  }
  return [...byShift.values()];
}

export async function listAttendance(query, scope) {
  const filter = {};
  const after = typeof query.after === 'string' ? query.after : '';
  if (after) {
    if (!isObjectId(after)) throw badRequest('`after` must be a punch id.');
    filter._id = { $gt: toObjectId(after) };
  }
  for (const [param, op] of [
    ['from', '$gte'],
    ['to', '$lte'],
  ]) {
    if (query[param] === undefined) continue;
    if (!isValidDate(query[param])) throw badRequest(`\`${param}\` must be a date (YYYY-MM-DD).`);
    filter.date = { ...filter.date, [op]: query[param] };
  }
  if (query.employeeId !== undefined) {
    if (!isObjectId(query.employeeId)) throw badRequest('`employeeId` must be an employee id.');
    filter.employeeId = toObjectId(query.employeeId);
  }
  const limit = Math.min(MAX_LIST, Math.max(1, Number.parseInt(query.limit, 10) || 50));

  if (scope) {
    const inScope = await Employee.find({ departmentId: { $in: [...scope].map(toObjectId) } }, { _id: 1 }).lean();
    const ids = inScope.map((e) => e._id);
    if (filter.employeeId && !ids.some((id) => id.equals(filter.employeeId))) throw forbidden('This employee belongs to a department you are not assigned to.');
    if (!filter.employeeId) filter.employeeId = { $in: ids };
  }

  const logs = await AttendanceLog.find(filter)
    .sort(after ? { _id: 1 } : { punchedAt: -1, _id: -1 })
    .limit(limit)
    .lean();
  const people = await Employee.find(
    { _id: { $in: [...new Set(logs.filter((l) => l.employeeId).map((l) => String(l.employeeId)))].map(toObjectId) } },
    { idNo: 1, name: 1, firstName: 1, middleName: 1, lastName: 1, nameSuffix: 1, idPicture: 1 }
  ).lean();
  const personOf = new Map(people.map((p) => [String(p._id), p]));

  return logs.map((log) => {
    const person = log.employeeId ? personOf.get(String(log.employeeId)) : null;
    return {
      id: String(log._id),
      employeeId: log.employeeId ? String(log.employeeId) : '',
      employee: person
        ? {
            id: String(person._id),
            idNo: person.idNo,
            name: person.name || [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' '),
            idPicture: person.idPicture?.fileId ? { fileId: String(person.idPicture.fileId) } : null,
          }
        : null,
      pin: log.pin,
      deviceSerial: log.deviceSerial,
      verifyMode: log.verifyMode ?? 0, // 1 fingerprint, 15 face, 4 card, 0 password… (ZKTeco numbering)
      date: log.date,
      time: log.time,
      punchedAt: log.punchedAt,
      receivedAt: log.createdAt,
      type: log.type,
      source: log.source,
      shiftDate: log.shiftDate,
      shiftCode: log.shiftCode,
      rangeStart: log.rangeStart,
      rangeEnd: log.rangeEnd,
      lateMinutes: log.lateMinutes,
      undertimeMinutes: log.undertimeMinutes,
      live: log.live,
      override: log.override?.shiftDate
        ? {
            shiftDate: log.override.shiftDate,
            type: log.override.type,
            reason: log.override.reason,
            byName: log.override.byName ?? '',
            at: log.override.at,
          }
        : null,
    };
  });
}

/* ---------- fixing a shift's missing punch by hand ---------- */

/** Admins, and users ticked "Can fix attendance" on the Users page. */
export const canFixAttendance = (user) => user?.role === ADMIN_ROLE || Boolean(user?.canFixAttendance);

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * POST /attendance/fixes — records a scheduled shift's missing clock-in or clock-out (`type`) for
 * `shiftDate`, with a `reason`: either an existing punch of theirs (`punchId`, e.g. a clock-out
 * past the Configuration window) taken as it, or a punch added at `date` (the shift's date or the
 * next day, for a night shift) `time` ('HH:mm'). Only for users allowed to fix attendance, an
 * employee in their departments, a day they have a working shift, and only once per shift and type
 * (undo it first to change it). Returns { id } of the punch.
 */
export async function fixPunch(body, scope, user) {
  if (!canFixAttendance(user)) throw forbidden('You aren’t allowed to fix attendance (Users page: “Can fix attendance”).');
  const check = new Checker();
  const employeeId = check.id(body.employeeId, 'employeeId', { required: true });
  const shiftDate = check.date(body.shiftDate, 'shiftDate', { required: true });
  const type = check.oneOf(body.type, 'type', ['in', 'out'], { message: 'Choose clock-in or clock-out.' });
  const reason = check.string(body.reason, 'reason', { required: true, max: 300, requiredMessage: 'Enter the reason.' });
  const punchId = check.id(body.punchId, 'punchId');
  const date = punchId ? '' : check.date(body.date ?? shiftDate, 'date', { required: true });
  const time = punchId ? '' : check.string(body.time, 'time', { required: true, requiredMessage: 'Enter the time.' });
  if (time && !HHMM.test(time)) check.error('time', 'Enter a time like 17:30.');
  if (date && shiftDate && date !== shiftDate && date !== addDays(shiftDate, 1)) check.error('date', 'Use the shift’s date or the next day.');
  check.done('Unable to record the punch.');

  const employee = await Employee.findById(employeeId, { idNo: 1, departmentId: 1 }).lean();
  if (!employee) throw notFound('Employee');
  if (scope && !scope.has(String(employee.departmentId))) throw forbidden('This employee belongs to a department you are not assigned to.');

  const shift = await Shift.findOne({ employeeId: employee._id, date: shiftDate }, { code: 1 }).lean();
  const code = shift && (await ShiftCode.findOne({ code: shift.code }, { ranges: 1 }).collation({ locale: 'en', strength: 2 }).lean());
  if (!code?.ranges?.length) throw badRequest('They have no working shift that day.', { shiftDate: 'No working shift that day.' });
  if (await AttendanceLog.exists({ employeeId: employee._id, 'override.shiftDate': shiftDate, 'override.type': type })) {
    throw conflict(`That shift already has a ${type === 'in' ? 'clock-in' : 'clock-out'} recorded by hand — undo it first.`);
  }

  const override = { shiftDate, type, reason, byId: user?._id, byName: user?.name || user?.username || '', at: new Date() };
  if (punchId) {
    const log = await AttendanceLog.findById(punchId);
    if (!log || String(log.employeeId) !== String(employee._id)) throw notFound('Punch');
    if (log.override?.shiftDate) throw conflict('That punch is already recorded for a shift — undo it first.');
    log.override = { ...override, previousType: log.type };
    log.type = type;
    await log.save();
    return { id: String(log._id) };
  }
  const punchedAt = new Date(`${date}T${time}:00`);
  const created = await AttendanceLog.create({
    deviceSerial: 'manual',
    pin: String(employee.idNo || employee._id),
    date,
    time: `${time}:00`,
    punchedAt,
    employeeId: employee._id,
    type,
    source: 'manual',
    shiftDate,
    shiftCode: shift.code,
    live: false,
    override,
  });
  return { id: String(created._id) };
}

/** DELETE /attendance/fixes/:punchId — undoes a fix: an added punch is removed, a taken one goes back. */
export async function undoFix(punchId, scope, user) {
  if (!canFixAttendance(user)) throw forbidden('You aren’t allowed to fix attendance (Users page: “Can fix attendance”).');
  if (!isObjectId(punchId)) throw notFound('Punch');
  const log = await AttendanceLog.findById(punchId);
  if (!log?.override?.shiftDate) throw notFound('Recorded punch');
  if (scope) {
    const employee = await Employee.findById(log.employeeId, { departmentId: 1 }).lean();
    if (!employee || !scope.has(String(employee.departmentId))) throw forbidden('This employee belongs to a department you are not assigned to.');
  }
  if (log.source === 'manual') return log.deleteOne();
  log.type = log.override.previousType || log.type;
  log.override = undefined;
  return log.save();
}
