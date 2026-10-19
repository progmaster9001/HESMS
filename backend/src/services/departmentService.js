import { conflict } from '../lib/httpErrors.js';
import { Checker } from '../lib/validation.js';
import { Department, Employee, Position, Preset, Schedule, ShiftCode, User } from '../models/index.js';
import { assertInScope, findByIdOr404, isTaken } from './common.js';

/** Every department: each main department (creation order) followed by its own sub-departments. */
export async function listDepartments() {
  const all = await Department.find().sort({ sortKey: 1, _id: 1 });
  const ordered = [];
  for (const main of all.filter((d) => !d.parentId)) {
    ordered.push(main, ...all.filter((d) => String(d.parentId) === String(main._id)));
  }
  const placed = new Set(ordered.map((d) => String(d._id)));
  return [...ordered, ...all.filter((d) => !placed.has(String(d._id)))];
}

async function validate(body, current, scope) {
  const check = new Checker();
  const name = check.string(body.name, 'name', { required: true, max: 100, requiredMessage: 'Enter a department name.' });
  const parentId = check.id(body.parentId, 'parentId');
  check.done('Unable to save department.');

  if (await isTaken(Department, 'name', name, { excludeId: current?._id })) check.error('name', 'That name is already in the list.');

  if (parentId) {
    const parent = await Department.findById(parentId).lean();
    if (!parent || parent.parentId) check.error('parentId', 'Choose a main department as the parent.');
    else if (current && (String(current._id) === parentId || (await Department.exists({ parentId: current._id })))) {
      check.error('parentId', 'A department with sub-departments can’t become one.');
    }
  } else if (scope && (!current || current.parentId)) {
    // A department-limited user works inside their departments: anything new goes under one of them.
    check.error('parentId', 'Choose a parent department.');
  }
  check.done('Unable to save department.');
  if (scope && parentId) assertInScope(scope, parentId);
  return { name, parentId };
}

export async function createDepartment(body, scope) {
  const fields = await validate(body, null, scope);
  return Department.create(fields);
}

export async function updateDepartment(id, body, scope) {
  const department = await findByIdOr404(Department, id, 'Department');
  assertInScope(scope, department._id);
  const { name, parentId } = await validate(body, department, scope);
  const parentChanged = String(department.parentId ?? '') !== String(parentId ?? '');
  department.name = name;
  department.parentId = parentId;
  if (parentChanged) department.sortKey = new Date(); // moves to the end of its new group
  return department.save();
}

/**
 * Deleting is refused while anything that needs the department still points at it — employees,
 * sub-departments, positions, schedules (historical record). Lighter references are cleaned up:
 * shift codes and user scopes drop it, presets for it are removed.
 */
export async function deleteDepartment(id, scope) {
  const department = await findByIdOr404(Department, id, 'Department');
  assertInScope(scope, department._id);

  if (await Employee.exists({ departmentId: department._id })) throw conflict('Move its employees to another department first.');
  if (await Department.exists({ parentId: department._id })) throw conflict('Delete its sub-departments first.');
  // A position only here keeps it; one also elsewhere just loses it (below).
  if (await Position.exists({ departmentIds: { $size: 1, $all: [department._id] } })) {
    throw conflict('Positions belong only to this department — give them another department or delete them first.');
  }
  if (await Schedule.exists({ $or: [{ departmentId: department._id }, { subDepartmentIds: department._id }] })) {
    throw conflict('Schedules exist for this department, so it is kept for the record.');
  }

  await User.updateMany({ 'scope.departmentIds': department._id }, { $pull: { 'scope.departmentIds': department._id } });
  await Employee.updateMany({ previousDepartmentId: department._id }, { previousDepartmentId: null });
  await ShiftCode.updateMany({ departmentIds: department._id }, { $pull: { departmentIds: department._id } });
  await ShiftCode.updateMany({ 'ranges.departmentIds': department._id }, { $pull: { 'ranges.$[].departmentIds': department._id } });
  await Preset.deleteMany({ departmentId: department._id });
  await Preset.updateMany({ subDepartmentIds: department._id }, { $pull: { subDepartmentIds: department._id } });
  await Position.updateMany({ departmentIds: department._id }, { $pull: { departmentIds: department._id } });
  await department.deleteOne();
}
