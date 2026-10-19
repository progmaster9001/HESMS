import mongoose from 'mongoose';
import { ADMIN_ROLE } from '../lib/domain.js';
import {
  AttendanceDevice,
  AttendanceLog,
  Department,
  Doctor,
  DoctorCredential,
  Employee,
  Holiday,
  Position,
  Preset,
  Role,
  SalaryClassification,
  Schedule,
  ScheduleVersion,
  Setting,
  Shift,
  ShiftCode,
  Status,
  User,
} from '../models/index.js';
import { hashPassword } from '../services/userService.js';
import {
  DEFAULT_ROLES,
  sampleDepartments,
  sampleEmployees,
  samplePositions,
  sampleSalaryClassifications,
  sampleShiftCodes,
  sampleStatuses,
  sampleUsers,
} from './sampleData.js';
import { philippineHolidaysFor } from './philippineHolidays.js';
import { allRangesOf, shiftCodesFor } from './shiftCodesFor.js';
import { buildStressData } from './stressData.js';

/**
 * Loads the sample data into an EMPTY database. It never runs on its own (not on server start),
 * refuses to touch a database that already has data unless `reset` is given, and refuses
 * `reset` when NODE_ENV=production.
 *
 *   npm run seed                      # empty database only
 *   npm run seed -- --reset           # wipe app data first (development only)
 *   npm run seed -- --stress=50       # plus 50 extra employees per department (layout testing)
 */

const MODELS = [AttendanceDevice, AttendanceLog, Department, Doctor, DoctorCredential, Employee, Holiday, Position, Preset, Role, SalaryClassification, Schedule, ScheduleVersion, Setting, Shift, ShiftCode, Status, User];

export async function databaseHasData() {
  const counts = await Promise.all(MODELS.map((Model) => Model.estimatedDocumentCount()));
  return counts.some((n) => n > 0);
}

/**
 * Deletes all the app's data: every record, uploaded file and sign-in session (`migrations` too, with
 * `everything`: a database about to be set up from scratch). Development only — refused when
 * NODE_ENV=production. Used by `npm run seed -- --reset` and `npm run db:empty`.
 */
export async function wipeDatabase({ everything = false } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database.');
  await Promise.all(MODELS.map((Model) => Model.deleteMany({})));
  const db = mongoose.connection.db;
  for (const name of ['attachments.files', 'attachments.chunks', 'sessions', ...(everything ? ['migrations'] : [])]) {
    await db.collection(name).deleteMany({});
  }
}

export async function seedDatabase({ reset = false, stress = 0 } = {}) {
  // The sample data includes demo accounts with published passwords — never in production.
  // A production database is set up with `npm run create-admin` instead.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Sample data is for development only. To set up a production database, run `npm run create-admin`.');
  }
  if (reset) await wipeDatabase();
  else if (await databaseHasData()) {
    throw new Error('The database already has data — nothing was changed. Use `npm run seed -- --reset` to start over (development only).');
  }

  // Seed keys ('nursing', 'emp-1', …) → ObjectIds, created in seed order so creation order (and
  // so list order) matches the sample.
  const ids = new Map();
  const idFor = (key) => {
    if (!key) return null;
    if (!ids.has(key)) ids.set(key, new mongoose.Types.ObjectId());
    return ids.get(key);
  };

  const extra = stress > 0 ? buildStressData({ departments: sampleDepartments, positions: samplePositions, perDepartment: stress }) : null;
  const allEmployees = [...sampleEmployees, ...(extra?.employees ?? [])];

  const base = Date.now();
  await Department.insertMany(
    sampleDepartments.map((d, i) => ({ _id: idFor(d.id), name: d.name, parentId: idFor(d.parentId), sortKey: new Date(base + i) }))
  );
  await SalaryClassification.insertMany(sampleSalaryClassifications.map(({ id, ...c }) => ({ _id: idFor(id), ...c })));
  await Position.insertMany(
    samplePositions.map(({ id, departmentId, salaryClassificationId, ...p }) => ({
      _id: idFor(id),
      ...p,
      departmentIds: departmentId ? [idFor(departmentId)] : [],
      salaryClassificationId: idFor(salaryClassificationId),
    }))
  );
  await Status.insertMany(sampleStatuses.map(({ id, ...s }) => ({ _id: idFor(id), ...s })));
  // Shift codes no longer belong to departments; each employee gets their department's (see shiftCodesFor.js).
  await ShiftCode.insertMany(sampleShiftCodes.map(({ id, departments: _departments, group, ...s }) => ({ _id: idFor(id), ...s, groups: group ? [group] : [] })));
  const codesFor = shiftCodesFor(sampleDepartments, sampleShiftCodes);
  await Employee.insertMany(
    allEmployees.map(({ id, departmentId, ...e }) => ({
      _id: idFor(id),
      ...e,
      departmentId: idFor(departmentId),
      shiftCodeIds: codesFor(departmentId).map(idFor),
      shiftRanges: allRangesOf(sampleShiftCodes, codesFor(departmentId)).map((r) => ({ ...r, shiftCodeId: idFor(r.shiftCodeId) })),
    }))
  );

  // The usual Philippine holidays (fixed ones repeat yearly; movable ones for this year and next),
  // for the Holidays page and Home's calendar.
  const thisYear = new Date().getFullYear();
  const sampleHolidays = philippineHolidaysFor([thisYear, thisYear + 1]);
  await Holiday.insertMany(sampleHolidays);

  await Role.insertMany(DEFAULT_ROLES.filter((name) => name !== ADMIN_ROLE).map((name) => ({ name, privileges: {} })));
  await User.insertMany(
    await Promise.all(
      sampleUsers.map(async ({ id, password, ...u }) => ({
        _id: idFor(id),
        ...u,
        passwordHash: await hashPassword(password),
        scope: { limited: false, departmentIds: [] },
      }))
    )
  );

  if (extra) {
    const shifts = Object.entries(extra.shifts).flatMap(([employeeId, byDate]) =>
      Object.entries(byDate).map(([date, code]) => ({ employeeId: idFor(employeeId), date, code }))
    );
    await Shift.insertMany(shifts);
    await Schedule.insertMany(
      Object.values(extra.schedules).map(({ id, departmentId, employeeIds, signatoryIds, ...s }) => ({
        _id: idFor(id),
        ...s,
        departmentId: idFor(departmentId),
        employeeIds: employeeIds.map(idFor),
        signatoryIds: signatoryIds.map(idFor),
      }))
    );
  }

  return {
    departments: sampleDepartments.length,
    positions: samplePositions.length,
    salaryClassifications: sampleSalaryClassifications.length,
    statuses: sampleStatuses.length,
    shiftCodes: sampleShiftCodes.length,
    employees: allEmployees.length,
    users: sampleUsers.length,
    holidays: sampleHolidays.length,
    schedules: extra ? Object.keys(extra.schedules).length : 0,
  };
}
