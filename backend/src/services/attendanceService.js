import os from 'node:os';
import { badRequest, forbidden } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';
import { Checker, isObjectId, isValidDate, toObjectId } from '../lib/validation.js';
import { AttendanceDevice, AttendanceLog, Employee, Shift, ShiftCode } from '../models/index.js';
import { findByIdOr404 } from './common.js';
import { getSettings } from './settingsService.js';

/**
 * Attendance from fingerprint devices: storing the punches they send (routes/deviceRoutes.js),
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

/**
 * The device with this serial number, created (not allowed yet) on its first contact. `created`
 * says whether it was just added. Its last-contact time is refreshed at most every 30 seconds —
 * devices poll every few seconds.
 */
export async function touchDevice(serialNumber, rawAddress) {
  const now = new Date();
  const address = String(rawAddress ?? '').replace(/^::ffff:/, ''); // an IPv4 address as Node reports it on a dual-stack socket
  const existing = await AttendanceDevice.findOne({ serialNumber });
  if (existing) {
    if (!existing.lastSeenAt || now - existing.lastSeenAt > 30_000 || existing.lastAddress !== address) {
      existing.lastSeenAt = now;
      existing.lastAddress = address;
      await existing.save();
    }
    return { device: existing, created: false };
  }
  try {
    const device = await AttendanceDevice.create({ serialNumber, lastSeenAt: now, lastAddress: address });
    logger.info(`Attendance device ${serialNumber} (${address}) made contact; allow it on Employee Management › Configuration.`);
    return { device, created: true };
  } catch (error) {
    if (error?.code !== 11000) throw error; // two first requests at once: the other one created it
    return { device: await AttendanceDevice.findOne({ serialNumber }), created: false };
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

export async function updateDevice(id, body) {
  const device = await findByIdOr404(AttendanceDevice, id, 'Attendance device');
  if (typeof body?.allowed !== 'boolean') throw badRequest('Send { allowed: true | false }.', { allowed: 'Must be true or false.' });
  device.allowed = body.allowed;
  return device.save();
}

export async function deleteDevice(id) {
  const device = await findByIdOr404(AttendanceDevice, id, 'Attendance device');
  await device.deleteOne(); // its punches stay
}

/* ---------- asking a device to send its punches again ---------- */

const MAX_COMMANDS = 20; // kept per device (the latest)
const CATCH_UP_EVERY_MS = 10 * 60_000; // a reconnecting device is asked at most this often
const CATCH_UP_MARGIN_MINUTES = 60; // a catch-up starts this long before the latest punch already here

const pad2 = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD HH:mm:ss' in this computer's time — the device's own clock (see recordPunches). */
const deviceTime = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
/** ADMS: "send me your attendance log between these two times" (through the usual ATTLOG upload). */
const attlogQuery = (from, to) => `DATA QUERY ATTLOG StartTime=${from}\tEndTime=${to}`;

function queueCommand(device, kind, command, extra = {}) {
  const cmdId = device.nextCmdId;
  device.nextCmdId += 1;
  device.commands.push({ cmdId, kind, command, ...extra });
  if (device.commands.length > MAX_COMMANDS) device.commands.splice(0, device.commands.length - MAX_COMMANDS);
}

/**
 * Configuration › Fetch from device: asks the device to send its punches between two dates
 * (`{ from, to }`, 'YYYY-MM-DD', inclusive) again — e.g. after deleting an employee took theirs, or
 * to fill a gap. Firmware that knows the date-range query answers it; for older firmware the
 * device's bookmark is cleared too and it's told to CHECK, which makes it send everything it still
 * has. Either way the punches arrive as a normal upload, and ones already here are skipped. The
 * device gets the request when it next checks in (every few seconds while it's online).
 */
export async function requestFetch(id, body) {
  const device = await findByIdOr404(AttendanceDevice, id, 'Attendance device');
  const check = new Checker();
  const from = check.date(body?.from, 'from', { required: true, requiredMessage: 'Choose the first day.' });
  const to = check.date(body?.to, 'to', { required: true, requiredMessage: 'Choose the last day.' });
  if (from && to && from > to) check.error('to', 'Must be on or after the first day.');
  if (!device.allowed) check.error('allowed', 'Switch the device on first: its punches aren’t accepted yet.');
  check.done('Unable to ask the device for its punches.');

  const start = `${from} 00:00:00`;
  const end = `${to} 23:59:59`;
  device.attlogStamp = '';
  queueCommand(device, 'fetch', attlogQuery(start, end), { from: start, to: end });
  queueCommand(device, 'check', 'CHECK');
  return device.save();
}

/**
 * When a device (re)connects — its handshake — it's asked for everything since the latest punch
 * the app has from it (less an hour, in case its clock or upload order was off), so a gap while it
 * or the app was offline fills itself. At most every 10 minutes, only for an allowed device, and not
 * before its first punch (a device's first upload already sends everything it has). Returns whether
 * a request was queued.
 */
export async function queueCatchUp(device, now = new Date()) {
  if (!device.allowed) return false;
  if (device.lastCatchUpAt && now - device.lastCatchUpAt < CATCH_UP_EVERY_MS) return false;
  if (device.commands.some((c) => c.status === 'queued')) return false;
  device.lastCatchUpAt = now;
  const latest = await AttendanceLog.findOne({ deviceSerial: device.serialNumber }, { punchedAt: 1 }).sort({ punchedAt: -1 }).lean();
  if (latest) {
    const from = deviceTime(new Date(latest.punchedAt.getTime() - CATCH_UP_MARGIN_MINUTES * 60_000));
    queueCommand(device, 'catchUp', attlogQuery(from, deviceTime(now)), { from, to: deviceTime(now) });
  }
  await device.save();
  return Boolean(latest);
}

/** GET /iclock/getrequest: the queued commands as "C:<id>:<command>" lines (now marked sent), or null. */
export async function takeCommands(device, now = new Date()) {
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
 *   - each of their time ranges of a scheduled code is a candidate (all of that code's ranges if
 *     they have none picked);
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
    for (const range of ranges.length ? ranges : code.ranges) {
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
 * Punches already stored (devices resend) are skipped. Returns how many were new and how many of
 * those are live (just punched, worth announcing).
 */
export async function recordPunches(deviceSerial, punches, now = new Date()) {
  if (punches.length === 0) return { stored: 0, live: 0 };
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
      live: Math.abs(now - punchedAt) <= LIVE_MINUTES * 60_000,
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
  return { stored: inserted.length, live: inserted.filter((d) => d.live).length };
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
    { idNo: 1, name: 1, firstName: 1, middleName: 1, lastName: 1, idPicture: 1 }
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
    };
  });
}
