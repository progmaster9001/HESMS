import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

const { runMigrations } = await import('../src/migrations/index.js');
const { AttendanceDevice, Department, Employee, Holiday, ShiftCode } = await import('../src/models/index.js');

let ctx;
before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());

describe('migration: shift codes per employee', () => {
  it("gives existing employees their department's codes once, then drops the departments from the codes", async () => {
    // Make the database look like it did before: codes linked to departments, employees without a list.
    const nursing = await Department.findOne({ name: 'Nursing' }).lean();
    const icu = await Department.findOne({ name: 'ICU' }).lean();
    const accounting = await Department.findOne({ name: 'Accounting' }).lean();
    const am = await ShiftCode.findOne({ code: 'AM' }).lean();
    const ccu = await ShiftCode.findOne({ code: 'C-12M' }).lean();
    await ShiftCode.collection.updateMany({}, { $set: { departments: [] } });
    await ShiftCode.collection.updateOne({ _id: am._id }, { $set: { departments: [nursing._id, accounting._id] } });
    await ShiftCode.collection.updateOne({ _id: ccu._id }, { $set: { departments: [nursing._id] } });
    await Employee.collection.updateMany({}, { $unset: { shiftCodeIds: '' } });
    const nurse = await Employee.collection.insertOne({ idNo: 'M-1', firstName: 'Ana', lastName: 'Icu', name: 'Ana Icu', departmentId: icu._id });

    await runMigrations();

    const ids = (await Employee.collection.findOne({ _id: nurse.insertedId })).shiftCodeIds.map(String);
    assert.deepEqual(ids.sort(), [String(am._id), String(ccu._id)].sort()); // a sub-department gets its main one's codes
    const accountant = await Employee.collection.findOne({ departmentId: accounting._id });
    assert.deepEqual(accountant.shiftCodeIds.map(String), [String(am._id)]);
    assert.equal(await ShiftCode.collection.countDocuments({ departments: { $exists: true } }), 0);

    // …and every range of those codes (AM has two in the sample data).
    const nurseRanges = (await Employee.collection.findOne({ _id: nurse.insertedId })).shiftRanges;
    const amRangeIds = (await ShiftCode.findById(am._id).lean()).ranges.map((r) => r.id);
    assert.deepEqual(
      nurseRanges.filter((r) => String(r.shiftCodeId) === String(am._id)).map((r) => r.rangeId).sort(),
      [...amRangeIds].sort()
    );

    // Running again changes nothing.
    await Employee.collection.updateOne({ _id: nurse.insertedId }, { $set: { shiftCodeIds: [] } });
    await runMigrations();
    assert.deepEqual((await Employee.collection.findOne({ _id: nurse.insertedId })).shiftCodeIds, []);
  });
});

describe('migration: holidays repeat every year', () => {
  it('keeps one yearly holiday per name and day, keeps movable ones per year, and makes them active', async () => {
    // Before: one entry per year, without the new fields.
    await Holiday.collection.deleteMany({});
    await Holiday.collection.insertMany([
      { name: 'Christmas Day', date: '2026-12-25', type: 'regular' },
      { name: 'Christmas Day', date: '2027-12-25', type: 'regular' },
      { name: 'Good Friday', date: '2026-04-03', type: 'regular' },
      { name: 'Good Friday', date: '2027-03-26', type: 'regular' },
      { name: 'Hospital Foundation Day', date: '2026-10-22', type: 'specialWorking' },
    ]);

    await runMigrations();

    const after = await Holiday.collection.find({}, { projection: { _id: 0, name: 1, date: 1, repeatsYearly: 1, active: 1 } }).sort({ date: 1 }).toArray();
    assert.deepEqual(after, [
      { name: 'Good Friday', date: '2026-04-03', repeatsYearly: false, active: true },
      { name: 'Hospital Foundation Day', date: '2026-10-22', repeatsYearly: true, active: true },
      { name: 'Christmas Day', date: '2026-12-25', repeatsYearly: true, active: true },
      { name: 'Good Friday', date: '2027-03-26', repeatsYearly: false, active: true },
    ]);

    // Running again changes nothing (a later choice stays).
    await Holiday.collection.updateOne({ name: 'Christmas Day' }, { $set: { active: false } });
    await runMigrations();
    assert.equal((await Holiday.collection.findOne({ name: 'Christmas Day' })).active, false);
  });
});

describe('migration: devices switched on before Connect existed', () => {
  it('count as connected since their last contact; others are left alone', async () => {
    const seen = new Date('2026-10-04T08:00:00');
    await AttendanceDevice.collection.insertMany([
      { serialNumber: 'OLD-ON', allowed: true, lastSeenAt: seen, commands: [] },
      { serialNumber: 'OLD-OFF', allowed: false, lastSeenAt: seen, commands: [] },
    ]);
    await runMigrations();
    assert.deepEqual((await AttendanceDevice.collection.findOne({ serialNumber: 'OLD-ON' })).connectedAt, seen);
    assert.equal((await AttendanceDevice.collection.findOne({ serialNumber: 'OLD-OFF' })).connectedAt, undefined);
  });
});

describe('migration: attendance became its own privilege', () => {
  it('roles that could view employees can see attendance, once', async () => {
    const { Role } = await import('../src/models/index.js');
    const mongoose = (await import('mongoose')).default;
    await mongoose.connection.collection('migrations').deleteOne({ _id: 'attendancePrivilege' });
    await Role.collection.updateOne({ name: 'User' }, { $set: { privileges: { employees: { view: true } } } });
    await Role.collection.updateOne({ name: 'Human Resource' }, { $set: { privileges: { schedule: { view: true } } } });

    await runMigrations();
    assert.deepEqual((await Role.collection.findOne({ name: 'User' })).privileges.attendance, { view: true });
    assert.equal((await Role.collection.findOne({ name: 'Human Resource' })).privileges.attendance, undefined);

    // Unticked later: it stays unticked.
    await Role.collection.updateOne({ name: 'User' }, { $unset: { 'privileges.attendance': '' } });
    await runMigrations();
    assert.equal((await Role.collection.findOne({ name: 'User' })).privileges.attendance, undefined);
  });
});

describe('migration: schedule rows follow the roster order', () => {
  it("puts each roster in the order employees were added, once; later orders are kept", async () => {
    const { Schedule } = await import('../src/models/index.js');
    const mongoose = (await import('mongoose')).default;
    await mongoose.connection.collection('migrations').deleteOne({ _id: 'scheduleRosterOrder' });
    const nursing = await Department.findOne({ name: 'Nursing' }).lean();
    const people = await Employee.find({}).sort({ createdAt: 1, _id: 1 }).limit(3).lean();
    const reversed = people.map((p) => p._id).reverse();
    const { insertedId } = await Schedule.collection.insertOne({ departmentId: nursing._id, year: 2031, month: 0, period: 1, name: 'Order', employeeIds: reversed });

    await runMigrations();
    const ordered = (await Schedule.collection.findOne({ _id: insertedId })).employeeIds.map(String);
    assert.deepEqual(ordered, people.map((p) => String(p._id)));

    // Rearranged afterwards: left as it is.
    await Schedule.collection.updateOne({ _id: insertedId }, { $set: { employeeIds: reversed } });
    await runMigrations();
    assert.deepEqual((await Schedule.collection.findOne({ _id: insertedId })).employeeIds.map(String), reversed.map(String));
    await Schedule.collection.deleteOne({ _id: insertedId });
  });
});

describe('migration: schedules keep their signature lines and rows', () => {
  it('gives a schedule without them its lines as they print now, once', async () => {
    const { Schedule } = await import('../src/models/index.js');
    const nursing = await Department.findOne({ name: 'Nursing' }).lean();
    const someone = await Employee.findOne({ departmentId: nursing._id }).lean();
    const { insertedId } = await Schedule.collection.insertOne({ departmentId: nursing._id, year: 2032, month: 0, period: 1, name: 'Old', employeeIds: [someone._id], signatoryIds: [] });

    await runMigrations();
    const saved = await Schedule.collection.findOne({ _id: insertedId });
    assert.equal(saved.employeeLines[0].idNo, someone.idNo); // and each employee's row
    const lines = saved.signatories;
    assert.equal(lines.at(-1).label, 'Approved by:');

    // Kept from then on.
    await Schedule.collection.updateOne({ _id: insertedId }, { $set: { 'signatories.0.name': 'As it was' } });
    await runMigrations();
    assert.equal((await Schedule.collection.findOne({ _id: insertedId })).signatories[0].name, 'As it was');
    await Schedule.collection.deleteOne({ _id: insertedId });
  });
});

describe('migration: shift codes for all employees became for every department', () => {
  it('turns "All employees" into every main department, drops the flag, once', async () => {
    const [forAll, notForAll] = await ShiftCode.find().sort({ _id: 1 }).limit(2).lean();
    await ShiftCode.collection.updateOne({ _id: forAll._id }, { $set: { allEmployees: true }, $unset: { departmentIds: '' } });
    await ShiftCode.collection.updateOne({ _id: notForAll._id }, { $set: { allEmployees: false, departmentIds: [] } });

    await runMigrations();
    const mains = (await Department.find({ parentId: null }).lean()).map((d) => String(d._id)).sort();
    const migrated = await ShiftCode.collection.findOne({ _id: forAll._id });
    assert.deepEqual(migrated.departmentIds.map(String).sort(), mains);
    assert.ok(!('allEmployees' in migrated));
    const untouched = await ShiftCode.collection.findOne({ _id: notForAll._id });
    assert.deepEqual(untouched.departmentIds, []);
    assert.ok(!('allEmployees' in untouched));
  });
});

describe('migration: Home cards became privileges', () => {
  it('existing roles keep every Home card, once', async () => {
    const { Role } = await import('../src/models/index.js');
    const mongoose = (await import('mongoose')).default;
    await mongoose.connection.collection('migrations').deleteOne({ _id: 'homeSectionPrivileges' });
    await Role.collection.updateOne({ name: 'User' }, { $set: { privileges: { schedule: { view: true } } } });

    await runMigrations();
    const user = (await Role.collection.findOne({ name: 'User' })).privileges;
    assert.deepEqual(user.homeToday, { view: true });
    assert.deepEqual(user.homeAttention, { view: true });
    assert.deepEqual(user.schedule, { view: true });

    // Unticked later: it stays unticked.
    await Role.collection.updateOne({ name: 'User' }, { $unset: { 'privileges.homeTeam': '' } });
    await runMigrations();
    assert.equal((await Role.collection.findOne({ name: 'User' })).privileges.homeTeam, undefined);
  });
});

describe('migration: position authority levels', () => {
  it('turns the old numbers and Regular into Head, Unit Head and Level I, once', async () => {
    const { Position } = await import('../src/models/index.js');
    const [a, b, c, d, e] = await Position.find().limit(5).lean();
    await Position.collection.updateOne({ _id: a._id }, { $set: { authorityLevel: 1 } });
    await Position.collection.updateOne({ _id: b._id }, { $set: { authorityLevel: 2 } });
    await Position.collection.updateOne({ _id: c._id }, { $set: { authorityLevel: 5 } });
    await Position.collection.updateOne({ _id: d._id }, { $unset: { authorityLevel: '' } });
    await Position.collection.updateOne({ _id: e._id }, { $set: { authorityLevel: 'regular' } });

    await runMigrations();

    const levelOf = async (p) => (await Position.collection.findOne({ _id: p._id })).authorityLevel;
    assert.deepEqual(
      [await levelOf(a), await levelOf(b), await levelOf(c), await levelOf(d), await levelOf(e)],
      ['head', 'unitHead', 'level1', 'level1', 'level1']
    );
    await Position.collection.updateOne({ _id: c._id }, { $set: { authorityLevel: 'head' } });
    await runMigrations();
    assert.equal(await levelOf(c), 'head', 'a level of the new kind is left as it is');
  });
});

describe('migration: positions back to one department', () => {
  it('takes the first of a position\'s department list as its department, once', async () => {
    const { Position } = await import('../src/models/index.js');
    const [a] = await Position.find().limit(1).lean();
    const other = (await Department.findOne({ _id: { $ne: a.departmentId } }).lean())._id;
    await Position.collection.updateOne({ _id: a._id }, { $set: { departmentIds: [a.departmentId, other] }, $unset: { departmentId: '' } });

    await runMigrations();

    const after = await Position.collection.findOne({ _id: a._id });
    assert.equal(String(after.departmentId), String(a.departmentId));
    assert.equal(after.departmentIds, undefined);
  });
});
