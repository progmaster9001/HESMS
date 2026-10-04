import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startTestApp } from './helpers.js';

const { runMigrations } = await import('../src/migrations/index.js');
const { Department, Employee, ShiftCode } = await import('../src/models/index.js');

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
