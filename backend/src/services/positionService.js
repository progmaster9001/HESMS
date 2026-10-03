import { conflict } from '../lib/httpErrors.js';
import { Checker } from '../lib/validation.js';
import { Department, Employee, Position, SalaryClassification } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

export const listPositions = () => Position.find().sort({ createdAt: 1, _id: 1 });

async function validate(body, current) {
  const check = new Checker();
  const fields = {
    name: check.string(body.name, 'name', { required: true, max: 100, requiredMessage: 'Enter a position name.' }),
    suffix: check.string(body.suffix, 'suffix', { max: 20 }),
    requiresLicense: check.boolean(body.requiresLicense, 'requiresLicense'),
    canSign: check.boolean(body.canSign, 'canSign'),
    departmentId: check.id(body.departmentId, 'departmentId', { required: true, requiredMessage: 'Choose a department.' }),
    salaryClassificationId: check.id(body.salaryClassificationId, 'salaryClassificationId'),
  };
  check.done('Unable to save position.');

  if (await isTaken(Position, 'name', fields.name, { excludeId: current?._id })) check.error('name', 'That position already exists.');
  if (!(await Department.exists({ _id: fields.departmentId }))) check.error('departmentId', 'Choose a department.');
  if (fields.salaryClassificationId && !(await SalaryClassification.exists({ _id: fields.salaryClassificationId }))) {
    check.error('salaryClassificationId', 'That salary classification no longer exists.');
  }
  check.done('Unable to save position.');
  return fields;
}

export async function createPosition(body) {
  return Position.create(await validate(body, null));
}

/** Employees hold their position by name, so a rename is carried over to every holder. */
export async function updatePosition(id, body) {
  const position = await findByIdOr404(Position, id, 'Position');
  const previousName = position.name;
  position.set(await validate(body, position));
  await position.save();
  if (previousName !== position.name) {
    await Employee.updateMany({ position: previousName }, { position: position.name });
  }
  return position;
}

export async function deletePosition(id) {
  const position = await findByIdOr404(Position, id, 'Position');
  if (await Employee.exists({ position: position.name })) throw conflict('This position is still assigned to employees.');
  await position.deleteOne();
}
