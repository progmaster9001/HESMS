import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { assertConfig, config } from '../src/config/env.js';
import { AttendanceLog } from '../src/models/index.js';
import { recordPunches } from '../src/services/attendanceService.js';
import { simulationDbArg, simulationUri } from '../src/seed/simulationTarget.js';

/**
 * `npm run add-punch -- <User ID or ID number> "<YYYY-MM-DD HH:mm>" [more times…]` — writes punches
 * straight into the SIMULATION database, at any date, for testing (development only). Unlike
 * `npm run punch`, no device is involved, so past dates aren't skipped: they're stored exactly as a
 * punch from a device would be (matched to the employee, read against their schedule), and the
 * Attendance tab counts them.
 *
 *   npm run add-punch -- E-0003 "2026-09-15 07:55" "2026-09-15 16:05"   # in and out on Sep 15
 *   npm run add-punch -- 3 "2026-09-15 07:55:30"                         # User ID 3 = E-0003
 *   npm run add-punch -- E-0003 "2026-09-15 07:55" --db=hhesms_sim2      # another simulation database
 *
 * Only ever a simulation database (its name must contain "sim", and never MONGODB_URI's), and
 * refused when NODE_ENV=production. Reload the employee's page to see the change.
 */
const args = process.argv.slice(2);
const [who, ...times] = args.filter((a) => !a.startsWith('--'));

try {
  assertConfig();
  if (config.isProduction) throw new Error('Test punches are for development only.');
  if (!who || times.length === 0) {
    throw new Error('Usage: npm run add-punch -- <User ID or ID number> "<YYYY-MM-DD HH:mm>" ["<YYYY-MM-DD HH:mm>" …] [--db=hhesms_sim]');
  }
  const punches = times.map((time) => {
    const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
    if (!match) throw new Error(`"${time}" isn't a date and time like "2026-09-15 07:55".`);
    const [, date, h, m, s = '00'] = match;
    return { pin: who.trim(), date, time: `${h.padStart(2, '0')}:${m}:${s}`, deviceStatus: 0, verifyMode: 1 };
  });

  const uri = simulationUri(config.mongodbUri, simulationDbArg(args));
  await connectDatabase(uri);
  // "119" and "E-0119" are the same User ID: skip a time already entered under either form.
  const sameId = (pin) => (/\d/.test(pin) ? String(Number(pin.replace(/\D/g, ''))) : pin.toUpperCase());
  const earlier = await AttendanceLog.find({ deviceSerial: 'TEST-ENTRY', date: { $in: punches.map((p) => p.date) } }, { pin: 1, date: 1, time: 1 }).lean();
  const entered = new Set(earlier.map((p) => `${sameId(p.pin)}|${p.date} ${p.time}`));
  const fresh = punches.filter((p) => !entered.has(`${sameId(p.pin)}|${p.date} ${p.time}`));
  const { inserted } = await recordPunches('TEST-ENTRY', fresh);
  const added = new Set(inserted.map((p) => `${p.date} ${p.time}`));
  for (const p of punches) {
    const saved = (await AttendanceLog.find({ deviceSerial: 'TEST-ENTRY', date: p.date, time: p.time }).populate('employeeId', 'name idNo').lean()).find(
      (log) => sameId(log.pin) === sameId(p.pin)
    );
    const whom = saved?.employeeId ? `${saved.employeeId.name} (${saved.employeeId.idNo})` : `nobody has User ID ${p.pin} (kept as unmatched)`;
    const reading = saved?.source === 'schedule' ? `${saved.type === 'in' ? 'clock-in' : 'clock-out'} for ${saved.shiftCode} on ${saved.shiftDate}` : 'no shift at that time';
    console.log(`${added.has(`${p.date} ${p.time}`) ? 'Added' : 'Already there'}: ${p.date} ${p.time} → ${whom}, ${reading}.`);
  }
  console.log('Reload the employee’s page to see it in their Attendance tab.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
