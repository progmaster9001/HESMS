import mongoose from 'mongoose';
import { ADMIN_ROLE, AUTHORITY_LEVELS } from '../lib/domain.js';
import { logger } from '../lib/logger.js';
import { employeeLinesFor, signatoryLinesFor } from '../services/scheduleService.js';
import { AttendanceDevice, Department, Employee, Holiday, Position, Role, Schedule, ShiftCode } from '../models/index.js';

/**
 * One-off data changes that existing databases need after an update. Run on API startup (after
 * connecting, before taking requests); each one checks whether it's still needed, so running them
 * again does nothing.
 */
export async function runMigrations() {
  await shiftCodesPerEmployee();
  await shiftRangesPerEmployee();
  await holidaysRepeatYearly();
  await devicesConnectedAt();
  await attendancePrivilege();
  await scheduleRosterOrder();
  await scheduleSignatoryLines();
  await scheduleEmployeeLines();
  await homeSectionPrivileges();
  await homeWeatherPrivilege();
  await shiftCodesForDepartments();
  await shiftCodeGroups();
  await positionAuthorityLevels();
  await positionOneDepartment();
}

/**
 * A position's designation level (`authorityLevel`) was a number (1 first), then Head, Unit head or
 * Regular; now it's Head, Unit Head, Level III, Level II or Level I (AUTHORITY_LEVELS). 1 becomes Head, 2
 * Unit Head, Regular (and any other number, or none) Level I. Done once: while any position has no
 * level of the current kind.
 */
async function positionAuthorityLevels() {
  const old = await Position.collection
    .find({ authorityLevel: { $nin: AUTHORITY_LEVELS } }, { projection: { authorityLevel: 1 } })
    .toArray();
  if (old.length === 0) return;
  const levelOf = (n) => (n === 1 ? 'head' : n === 2 ? 'unitHead' : 'level1');
  await Position.collection.bulkWrite(
    old.map((p) => ({ updateOne: { filter: { _id: p._id }, update: { $set: { authorityLevel: levelOf(p.authorityLevel) } } } }))
  );
  logger.info(`Migration: ${old.length} position(s) now have a designation level of Head, Unit Head, Level III, Level II or Level I.`);
}

/**
 * Versions 1.9.9 and 1.10.0 let a position belong to several departments (`departmentIds`); that was
 * taken back, so a position has one department (`departmentId`) again: the first of its list. Done
 * once: while any position has `departmentIds` and no `departmentId`.
 */
async function positionOneDepartment() {
  const listed = await Position.collection
    .find({ departmentIds: { $exists: true } }, { projection: { departmentId: 1, departmentIds: 1 } })
    .toArray();
  if (listed.length === 0) return;
  await Position.collection.bulkWrite(
    listed.map((p) => ({
      updateOne: {
        filter: { _id: p._id },
        update: { $set: { departmentId: p.departmentId ?? p.departmentIds?.[0] ?? null }, $unset: { departmentIds: '' } },
      },
    }))
  );
  logger.info(`Migration: ${listed.length} position(s) belong to one department again.`);
}

/**
 * A shift code counted toward one Total column (`group`); now toward any of them (`groups`).
 * Each keeps the one it had. Done once: while any shift code still has `group`.
 */
async function shiftCodeGroups() {
  const old = await ShiftCode.collection.find({ group: { $exists: true } }, { projection: { group: 1 } }).toArray();
  if (old.length === 0) return;
  await ShiftCode.collection.bulkWrite(
    old.map((c) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { groups: c.group ? [c.group] : [] }, $unset: { group: '' } } } }))
  );
  logger.info(`Migration: ${old.length} shift code(s) can now count toward several Total columns.`);
}

/**
 * A shift code was once marked "All employees"; now it names the departments whose employees all
 * get it (`departmentIds`; a main department covers its sub-departments). Codes that were for all
 * employees become for every main department, so nobody loses one; then the old flag goes. Done
 * once: while any shift code still has `allEmployees`.
 */
async function shiftCodesForDepartments() {
  const old = await ShiftCode.collection.find({ allEmployees: { $exists: true } }, { projection: { allEmployees: 1 } }).toArray();
  if (old.length === 0) return;
  const mainIds = (await Department.find({ parentId: null }, { _id: 1 }).lean()).map((d) => d._id);
  const forAll = old.filter((c) => c.allEmployees === true).map((c) => c._id);
  if (forAll.length > 0) await ShiftCode.collection.updateMany({ _id: { $in: forAll } }, { $set: { departmentIds: mainIds } });
  await ShiftCode.collection.updateMany({ allEmployees: { $exists: true } }, { $unset: { allEmployees: '' } });
  if (forAll.length > 0) logger.info(`Migration: ${forAll.length} shift code(s) for all employees are now for every department.`);
}

/**
 * Shift codes used to belong to (main) departments; now each employee has their own list
 * (`shiftCodeIds`, assigned on their employee form). Existing employees start with the codes their
 * department had, so schedules keep offering exactly what they did; then the departments are
 * dropped from the shift codes. Done once: while any shift code still has `departments`.
 */
async function shiftCodesPerEmployee() {
  const codes = await ShiftCode.collection.find({ departments: { $exists: true } }, { projection: { departments: 1 } }).toArray();
  if (codes.length === 0) return;

  const departments = await Department.collection.find({}, { projection: { parentId: 1 } }).toArray();
  const mainOf = new Map(departments.map((d) => [String(d._id), String(d.parentId ?? d._id)]));
  const employees = await Employee.collection.find({ shiftCodeIds: { $exists: false } }, { projection: { departmentId: 1 } }).toArray();

  const updates = employees.map((employee) => {
    const main = employee.departmentId ? mainOf.get(String(employee.departmentId)) : null;
    const shiftCodeIds = main ? codes.filter((c) => (c.departments ?? []).some((d) => String(d) === main)).map((c) => c._id) : [];
    return { updateOne: { filter: { _id: employee._id }, update: { $set: { shiftCodeIds } } } };
  });
  if (updates.length > 0) await Employee.collection.bulkWrite(updates);
  await ShiftCode.collection.updateMany({}, { $unset: { departments: '' } });
  logger.info(`Migration: ${updates.length} employees now have their own shift codes (from their department's); shift codes no longer belong to departments.`);
}

/**
 * Employees choose which time ranges of their shift codes they work (`shiftRanges`). Anyone without
 * that list yet gets every range of each of their codes: the same times they had before ranges
 * could be chosen. Done once per employee: while they have no `shiftRanges` at all.
 */
async function shiftRangesPerEmployee() {
  const employees = await Employee.collection.find({ shiftRanges: { $exists: false } }, { projection: { shiftCodeIds: 1 } }).toArray();
  if (employees.length === 0) return;
  const codes = await ShiftCode.collection.find({}, { projection: { ranges: 1 } }).toArray();
  const rangesOf = new Map(codes.map((c) => [String(c._id), (c.ranges ?? []).map((r) => r.id)]));
  const updates = employees.map((employee) => ({
    updateOne: {
      filter: { _id: employee._id },
      update: {
        $set: {
          shiftRanges: (employee.shiftCodeIds ?? []).flatMap((codeId) =>
            (rangesOf.get(String(codeId)) ?? []).map((rangeId) => ({ shiftCodeId: codeId, rangeId }))
          ),
        },
      },
    },
  }));
  await Employee.collection.bulkWrite(updates);
  logger.info(`Migration: ${updates.length} employees now have every time range of their shift codes.`);
}

/**
 * Holidays repeat every year (`repeatsYearly`) and can be switched off (`active`). Existing ones,
 * which were entered for one year each, become: one yearly holiday per name and month-day (the
 * earliest kept; the same holiday entered again for later years is dropped), except a name whose
 * date moves from year to year (Holy Week), which stays one-year entries. All are active. Done
 * once: while any holiday has no `repeatsYearly`.
 */
async function holidaysRepeatYearly() {
  const holidays = await Holiday.collection.find({ repeatsYearly: { $exists: false } }).sort({ date: 1 }).toArray();
  if (holidays.length === 0) return;

  const byName = new Map();
  for (const h of holidays) {
    const key = h.name.trim().toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(h);
  }
  const updates = [];
  let dropped = 0;
  for (const entries of byName.values()) {
    const days = new Set(entries.map((h) => h.date.slice(5)));
    if (days.size > 1) {
      // Moves from year to year: each entry stays for its own year.
      entries.forEach((h) => updates.push({ updateOne: { filter: { _id: h._id }, update: { $set: { repeatsYearly: false, active: true } } } }));
      continue;
    }
    const [kept, ...again] = entries;
    updates.push({ updateOne: { filter: { _id: kept._id }, update: { $set: { repeatsYearly: true, active: true } } } });
    again.forEach((h) => updates.push({ deleteOne: { filter: { _id: h._id } } }));
    dropped += again.length;
  }
  await Holiday.collection.bulkWrite(updates);
  logger.info(`Migration: holidays now repeat every year (${byName.size} holidays; ${dropped} duplicate later-year entries removed).`);
}

/**
 * Devices are now connected (Connect dialog) with a `connectedAt`, confirmed by their next check-in.
 * A device switched on before that has none: it counts as connected since its last contact, so it
 * isn't left "Connecting…" and Download data works. Done once: while such a device remains.
 */
async function devicesConnectedAt() {
  const result = await AttendanceDevice.collection.updateMany({ allowed: true, connectedAt: { $in: [null] } }, [
    { $set: { connectedAt: { $ifNull: ['$lastSeenAt', '$$NOW'] } } },
  ]);
  if (result.modifiedCount > 0) logger.info(`Migration: ${result.modifiedCount} attendance device(s) already switched on now count as connected.`);
}

/**
 * Seeing an employee's attendance (their Attendance & shifts tab, the punches, the clock-in
 * snackbar) became its own privilege, `attendance`; until then Employees › View covered it. Roles
 * that could view employees keep seeing attendance. Done once (recorded in `migrations`), so a
 * role it's later unticked for stays unticked.
 */
async function attendancePrivilege() {
  const done = mongoose.connection.collection('migrations');
  if (await done.findOne({ _id: 'attendancePrivilege' })) return;
  const result = await Role.collection.updateMany(
    { name: { $ne: ADMIN_ROLE }, 'privileges.employees.view': true, 'privileges.attendance': { $exists: false } },
    { $set: { 'privileges.attendance': { view: true } } }
  );
  await done.insertOne({ _id: 'attendancePrivilege', at: new Date() });
  if (result.modifiedCount > 0) {
    logger.info(`Migration: ${result.modifiedCount} role(s) that can view employees can now see their attendance (Users › Access matrix › Attendance & shifts).`);
  }
}

/**
 * A schedule's rows now follow its roster's order (`employeeIds`), which can be rearranged by
 * dragging. They used to follow the order employees were added to the system, so each existing
 * roster is put in that order once: every schedule looks as it did. Done once (`migrations` marker).
 */
async function scheduleRosterOrder() {
  const done = mongoose.connection.collection('migrations');
  if (await done.findOne({ _id: 'scheduleRosterOrder' })) return;
  const schedules = await Schedule.collection.find({}, { projection: { employeeIds: 1 } }).toArray();
  const employees = await Employee.collection.find({}, { projection: { createdAt: 1 } }).sort({ createdAt: 1, _id: 1 }).toArray();
  const rank = new Map(employees.map((e, index) => [String(e._id), index]));
  const rankOf = (id) => rank.get(String(id)) ?? Infinity; // anyone no longer there keeps their place at the end
  const updates = schedules
    .map((schedule) => {
      const ordered = [...(schedule.employeeIds ?? [])].sort((a, b) => (rankOf(a) === rankOf(b) ? 0 : rankOf(a) < rankOf(b) ? -1 : 1));
      const changed = ordered.some((id, index) => String(id) !== String(schedule.employeeIds[index]));
      return changed ? { updateOne: { filter: { _id: schedule._id }, update: { $set: { employeeIds: ordered } } } } : null;
    })
    .filter(Boolean);
  if (updates.length > 0) await Schedule.collection.bulkWrite(updates);
  await done.insertOne({ _id: 'scheduleRosterOrder', at: new Date() });
  if (updates.length > 0) logger.info(`Migration: ${updates.length} schedule(s) keep their rows' order now that it can be rearranged.`);
}

/**
 * Schedules keep their signature lines (`signatories`) from when they're made, so later changes to
 * names, positions or Print Settings don't rewrite them. Those made before then get theirs once,
 * as they print now. Per schedule: while it has no `signatories`.
 */
async function scheduleSignatoryLines() {
  const schedules = await Schedule.collection
    .find({ signatories: { $exists: false } }, { projection: { year: 1, month: 1, period: 1, signatoryIds: 1 } })
    .toArray();
  for (const schedule of schedules) {
    const signatories = await signatoryLinesFor(schedule, (schedule.signatoryIds ?? []).map(String));
    await Schedule.collection.updateOne({ _id: schedule._id }, { $set: { signatories } });
  }
  if (schedules.length > 0) logger.info(`Migration: ${schedules.length} schedule(s) now keep their signature lines as they print today.`);
}

/**
 * Schedules keep each employee's row (ID, name, position — `employeeLines`) from when they're put
 * on it. Those made before then get theirs once, as they show now (positions as of the period's
 * last day). Per schedule: while it has no `employeeLines`.
 */
async function scheduleEmployeeLines() {
  const schedules = await Schedule.collection
    .find({ employeeLines: { $exists: false } }, { projection: { year: 1, month: 1, period: 1, employeeIds: 1 } })
    .toArray();
  for (const schedule of schedules) {
    const employeeLines = await employeeLinesFor(schedule, (schedule.employeeIds ?? []).map(String));
    await Schedule.collection.updateOne({ _id: schedule._id }, { $set: { employeeLines } });
  }
  if (schedules.length > 0) logger.info(`Migration: ${schedules.length} schedule(s) now keep their employees' names and positions as they show today.`);
}

/**
 * Home's cards became privileges of their own (Users › Access matrix › Home). Every role had all of
 * them before, so each existing role keeps seeing all of them; new roles start with none, like every
 * other privilege. Done once (`migrations` marker). The cards there were then — a card added since
 * (e.g. Leave credits exceeded) starts unticked, like any new privilege.
 */
const ORIGINAL_HOME_SECTIONS = ['homeToday', 'homeHolidays', 'homeBirthdays', 'homePeriod', 'homeTeam', 'homeAttention'];

async function homeSectionPrivileges() {
  const done = mongoose.connection.collection('migrations');
  if (await done.findOne({ _id: 'homeSectionPrivileges' })) return;
  const grant = Object.fromEntries(ORIGINAL_HOME_SECTIONS.map((key) => [`privileges.${key}`, { view: true }]));
  const result = await Role.collection.updateMany({ name: { $ne: ADMIN_ROLE } }, { $set: grant });
  await done.insertOne({ _id: 'homeSectionPrivileges', at: new Date() });
  if (result.modifiedCount > 0) logger.info(`Migration: ${result.modifiedCount} role(s) keep every Home card (now ticked in Users › Access matrix › Home).`);
}

/**
 * Home's Weather card (above Duties today) arrived later: roles that see Duties today see it too -
 * it's only the day's weather. Done once (`migrations` marker), so unticking it afterwards sticks.
 */
async function homeWeatherPrivilege() {
  const done = mongoose.connection.collection('migrations');
  if (await done.findOne({ _id: 'homeWeatherPrivilege' })) return;
  const result = await Role.collection.updateMany(
    { name: { $ne: ADMIN_ROLE }, 'privileges.homeToday.view': true },
    { $set: { 'privileges.homeWeather': { view: true } } }
  );
  await done.insertOne({ _id: 'homeWeatherPrivilege', at: new Date() });
  if (result.modifiedCount > 0) logger.info(`Migration: ${result.modifiedCount} role(s) that see Duties today now see the Weather card too.`);
}
