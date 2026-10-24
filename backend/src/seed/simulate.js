import mongoose from 'mongoose';
import {
  AttendanceDevice,
  AttendanceLog,
  Department,
  Employee,
  Holiday,
  Position,
  Preset,
  Role,
  SalaryClassification,
  Schedule,
  Setting,
  Shift,
  ShiftCode,
  Status,
  User,
} from '../models/index.js';
import { hashPassword } from '../services/userService.js';
import { allRangesOf, shiftCodesFor } from './shiftCodesFor.js';
import { buildSimulatedAttendance } from './simulationAttendance.js';
import { buildSimulationData } from './simulationData.js';

/**
 * Replaces the CONNECTED database's contents with a simulated hospital (see simulationData.js).
 * Only ever pointed at a dedicated simulation database — scripts/simulate.js picks it and refuses
 * the one MONGODB_URI uses — and refused outright when NODE_ENV=production.
 *
 *   await simulateDatabase({ employees: 250, months: 6, ahead: 0, seed: 1 });
 */
export async function simulateDatabase(options = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Simulated data is for development only.');

  const data = buildSimulationData(options);

  // Start from nothing: the simulation owns this whole database.
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();

  // Seed keys ('nursing-icu', 'sim-emp-12', …) → ObjectIds, created in seed order.
  const ids = new Map();
  const idFor = (key) => {
    if (!key) return null;
    if (!ids.has(key)) ids.set(key, new mongoose.Types.ObjectId());
    return ids.get(key);
  };

  const base = Date.now();
  await Department.insertMany(
    data.departments.map((d, i) => ({ _id: idFor(d.id), name: d.name, parentId: idFor(d.parentId), sortKey: new Date(base + i) }))
  );
  await SalaryClassification.insertMany(data.salaryClassifications.map(({ id, ...c }) => ({ _id: idFor(id), ...c })));
  await Position.insertMany(
    data.positions.map(({ id, departmentId, salaryClassificationId, ...p }) => ({
      _id: idFor(id),
      ...p,
      departmentId: idFor(departmentId),
      salaryClassificationId: idFor(salaryClassificationId),
    }))
  );
  await Status.insertMany(data.statuses.map(({ id, ...s }) => ({ _id: idFor(id), ...s })));
  // Shift codes no longer belong to departments; each employee gets their department's (see shiftCodesFor.js).
  // A sample code's one `group` (its Total column: present, phyOff…) is stored as `groups`, as seed.js does.
  await ShiftCode.insertMany(
    data.shiftCodes.map(({ id, departments: _departments, group, ...s }) => ({ _id: idFor(id), ...s, groups: group ? [group] : [] }))
  );
  const codesFor = shiftCodesFor(data.departments, data.shiftCodes);
  await Employee.insertMany(
    data.employees.map(({ id, departmentId, previousDepartmentId, ...e }) => ({
      _id: idFor(id),
      ...e,
      departmentId: idFor(departmentId),
      previousDepartmentId: idFor(previousDepartmentId),
      shiftCodeIds: codesFor(departmentId).map(idFor),
      shiftRanges: allRangesOf(data.shiftCodes, codesFor(departmentId)).map((r) => ({ ...r, shiftCodeId: idFor(r.shiftCodeId) })),
    }))
  );

  await Schedule.insertMany(
    data.schedules.map(({ id, departmentId, employeeIds, signatoryIds, ...s }) => ({
      _id: idFor(id),
      ...s,
      departmentId: idFor(departmentId),
      employeeIds: employeeIds.map(idFor),
      signatoryIds: signatoryIds.map(idFor),
    }))
  );
  // Tens of thousands of shifts: in batches, without building a full document for each.
  const BATCH = 5000;
  for (let i = 0; i < data.shifts.length; i += BATCH) {
    await Shift.insertMany(
      data.shifts.slice(i, i + BATCH).map((s) => ({ employeeId: idFor(s.employeeId), date: s.date, code: s.code })),
      { lean: true }
    );
  }
  await Preset.insertMany(
    data.presets.map(({ id, departmentId, employeeIds, signatoryIds, ...p }) => ({
      _id: idFor(id),
      ...p,
      departmentId: idFor(departmentId),
      employeeIds: employeeIds.map(idFor),
      signatoryIds: signatoryIds.map(idFor),
    }))
  );

  // Biometric punches (fingerprint, face, card) for every worked shift in the schedule window — the rest of this month
  // (and any months ahead) too, so every month's attendance can be looked at — from one (allowed)
  // simulated device.
  const now = new Date();
  const until = new Date(`${data.window.to}T23:59:59`);
  const punches = buildSimulatedAttendance(data, { seed: options.seed ?? 1, until });
  // Connected a moment ago and has checked in since (its earlier punches above came as if downloaded).
  await AttendanceDevice.create({ serialNumber: 'SIM-DEVICE', allowed: true, connectedAt: new Date(now.getTime() - 1000), lastSeenAt: now, lastAddress: '192.168.1.50' });
  for (let i = 0; i < punches.length; i += BATCH) {
    await AttendanceLog.insertMany(
      punches.slice(i, i + BATCH).map((p) => ({
        ...p,
        employeeId: idFor(p.employeeId),
        deviceSerial: 'SIM-DEVICE',
        verifyMode: 1,
        source: 'schedule',
        live: false,
        createdAt: p.punchedAt,
        updatedAt: p.punchedAt,
      })),
      { lean: true }
    );
  }

  await Holiday.insertMany(data.holidays);
  await Role.insertMany(data.roles);
  await User.insertMany(
    await Promise.all(
      data.users.map(async ({ id, password, scope, ...u }) => ({
        _id: idFor(id),
        ...u,
        passwordHash: await hashPassword(password),
        scope: { limited: scope.limited, departmentIds: scope.departmentIds.map(idFor) },
      }))
    )
  );

  // The sidebar says it's the simulation, so it's never mistaken for the real database.
  await Setting.create({ _id: 'branding', value: { logoImage: '', appName: 'HESMS SIMULATION' } });

  return {
    window: data.window,
    counts: {
      departments: data.departments.length,
      positions: data.positions.length,
      employees: data.employees.length,
      schedules: data.schedules.length,
      shifts: data.shifts.length,
      punches: punches.length,
      presets: data.presets.length,
      holidays: data.holidays.length,
      users: data.users.length,
    },
  };
}
