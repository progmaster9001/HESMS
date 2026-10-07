import MDBReader from 'mdb-reader';
import { badRequest } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';
import { Checker } from '../lib/validation.js';
import { AttendanceLog } from '../models/index.js';
import { recordPunches } from './attendanceService.js';

/**
 * Settings › Biometric devices › Import from the attendance database: punches read from the
 * database of ZKTeco's desktop attendance software (ZKTime 5.0, ZKAccess, …) — att2000.mdb or
 * att.accdb on the computer it runs on. That software keeps every punch it ever downloaded, so it
 * still has them after the device's own logs were cleared.
 *
 * Its tables: CHECKINOUT (USERID, CHECKTIME, CHECKTYPE, VERIFYCODE, sn) — one row per punch, USERID
 * being the software's own number for the person — and USERINFO (USERID, Badgenumber), whose
 * Badgenumber is the User ID on the device. The file is only read, never changed, and isn't kept.
 */

/** Used as the device when a punch's row doesn't say which device it came from. */
export const ACCESS_SERIAL = 'ACCESS-DB';

/** The software's CHECKTYPE → the device's punch state (0 in, 1 out, 2 break-out, 3 break-in, 4 OT-in, 5 OT-out). */
const CHECK_TYPES = { I: 0, O: 1, o: 2, i: 3, 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 };

/** A table's real name, matched without regard to case ('checkinout' finds 'CHECKINOUT'). */
const findName = (names, wanted) => names.find((n) => n.toLowerCase() === wanted.toLowerCase());

function openDatabase(buffer, password) {
  try {
    const reader = new MDBReader(buffer, password ? { password } : undefined);
    return { reader, tables: reader.getTableNames() };
  } catch (error) {
    const message = String(error?.message ?? '');
    if (/password|decrypt|encrypt/i.test(message)) {
      throw badRequest('The database is password-protected, or the password is wrong.', { password: 'Enter the database’s password.' });
    }
    throw badRequest('That file isn’t an Access database the app can read. Choose att2000.mdb or att.accdb.', { file: 'Not a readable Access database.' });
  }
}

/** A table's rows, only the wanted columns (each found without regard to case; missing ones left out). */
function rowsOf(reader, tableName, wanted) {
  const table = reader.getTable(tableName);
  const names = table.getColumnNames();
  const columns = Object.fromEntries(wanted.map((w) => [w, findName(names, w)]).filter(([, n]) => n));
  const data = table.getData({ columns: Object.values(columns) });
  return { columns, data };
}

/** An Access date/time (read as a Date whose UTC fields are the wall time) → ['YYYY-MM-DD', 'HH:mm:ss']. */
const wallTime = (value) => {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  const iso = value.toISOString(); // e.g. 2026-10-06T07:58:12.000Z
  return [iso.slice(0, 10), iso.slice(11, 19)];
};

/**
 * Reads the punches dated `from`…`to` ('YYYY-MM-DD', inclusive) out of the uploaded database and
 * stores the new ones, each read against its employee's schedule like a punch from a device. A
 * punch already here — from the device or an earlier import — is skipped. Nothing is announced on
 * screen (they're old punches). Returns the counts for the dialog.
 */
export async function importAccessDatabase(file, body, now = new Date()) {
  const check = new Checker();
  if (!file?.buffer?.length) check.error('file', 'Choose the attendance database file.');
  const from = check.date(body?.from, 'from', { required: true, requiredMessage: 'Choose the first day.' });
  const to = check.date(body?.to, 'to', { required: true, requiredMessage: 'Choose the last day.' });
  if (from && to && from > to) check.error('to', 'Must be on or after the first day.');
  check.done('Unable to import.');

  const password = typeof body?.password === 'string' ? body.password : '';
  const { reader, tables } = openDatabase(file.buffer, password);
  const punchTable = findName(tables, 'CHECKINOUT');
  if (!punchTable) {
    throw badRequest(
      `This database has no CHECKINOUT table, so it isn’t the attendance software’s. Its tables: ${tables.slice(0, 12).join(', ') || 'none'}.`,
      { file: 'No CHECKINOUT table.' }
    );
  }

  // The software's number for each person → their User ID on the device.
  const badges = new Map();
  const userTable = findName(tables, 'USERINFO');
  if (userTable) {
    const { columns, data } = rowsOf(reader, userTable, ['USERID', 'Badgenumber']);
    for (const row of data) {
      const badge = String(row[columns.Badgenumber] ?? '').trim();
      if (row[columns.USERID] != null && badge) badges.set(String(row[columns.USERID]), badge);
    }
  }

  const { columns, data } = rowsOf(reader, punchTable, ['USERID', 'CHECKTIME', 'CHECKTYPE', 'VERIFYCODE', 'sn']);
  if (!columns.USERID || !columns.CHECKTIME) {
    throw badRequest('The CHECKINOUT table has no USERID or CHECKTIME column.', { file: 'Unexpected CHECKINOUT columns.' });
  }

  const punches = [];
  for (const row of data) {
    const when = wallTime(row[columns.CHECKTIME]);
    if (!when || when[0] < from || when[0] > to) continue;
    const userId = row[columns.USERID];
    if (userId == null) continue;
    const pin = badges.get(String(userId)) ?? String(userId);
    if (pin.length > 32) continue;
    const serial = String(row[columns.sn] ?? '').trim().slice(0, 64) || ACCESS_SERIAL;
    punches.push({
      serial,
      pin,
      date: when[0],
      time: when[1],
      deviceStatus: CHECK_TYPES[String(row[columns.CHECKTYPE] ?? '').trim()] ?? 0,
      verifyMode: Number(row[columns.VERIFYCODE]) || 0,
    });
  }

  // Already here — received from the device, or imported before — whichever device it's under.
  const existing = await AttendanceLog.find({ date: { $gte: from, $lte: to } }, { pin: 1, date: 1, time: 1 }).lean();
  const have = new Set(existing.map((p) => `${p.pin}|${p.date} ${p.time}`));
  const seen = new Set();
  const fresh = punches.filter((p) => {
    const key = `${p.pin}|${p.date} ${p.time}`;
    if (have.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  let added = 0;
  let unmatched = 0;
  const bySerial = new Map();
  for (const p of fresh) bySerial.set(p.serial, [...(bySerial.get(p.serial) ?? []), p]);
  for (const [serial, group] of bySerial) {
    const { inserted } = await recordPunches(serial, group.map(({ serial: _s, ...p }) => p), now, { announce: false });
    added += inserted.length;
    unmatched += inserted.filter((d) => !d.employeeId).length;
  }

  if (added > 0) logger.info(`Attendance: ${added} punch${added === 1 ? '' : 'es'} imported from the attendance database (${from} to ${to}).`);
  return {
    from,
    to,
    found: punches.length, // in the date range
    added,
    alreadyHad: punches.length - added,
    unmatched, // of the added ones, User IDs no employee has
    people: new Set(punches.map((p) => p.pin)).size,
  };
}
