import { logger } from '../lib/logger.js';
import { Department, Employee, ShiftCode } from '../models/index.js';

/**
 * One-off data changes that existing databases need after an update. Run on API startup (after
 * connecting, before taking requests); each one checks whether it's still needed, so running them
 * again does nothing.
 */
export async function runMigrations() {
  await shiftCodesPerEmployee();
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
