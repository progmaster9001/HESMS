import { PROTECTED_STATUS_NAMES, STATUS_COLORS } from '../lib/domain.js';
import { conflict } from '../lib/httpErrors.js';
import { Checker } from '../lib/validation.js';
import { Employee, Status } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

export const listStatuses = () => Status.find().sort({ createdAt: 1, _id: 1 });

async function validate(body, current) {
  const check = new Checker();
  const fields = {
    name: check.string(body.name, 'name', { required: true, max: 60, requiredMessage: 'Enter a status name.' }),
    color: check.oneOf(body.color, 'color', STATUS_COLORS, { fallback: 'gray', message: 'Choose one of the palette colours.' }),
    includedInScheduling: check.boolean(body.includedInScheduling, 'includedInScheduling', true),
    assignablePositionDepartment: check.boolean(body.assignablePositionDepartment, 'assignablePositionDepartment', true),
    endsEmployment: check.boolean(body.endsEmployment, 'endsEmployment', false),
  };
  check.done('Unable to save status.');
  if (await isTaken(Status, 'name', fields.name, { excludeId: current?._id })) check.error('name', 'That name is already in the list.');
  check.done('Unable to save status.');
  return fields;
}

export async function createStatus(body) {
  return Status.create(await validate(body, null));
}

/** Employees hold their status by name, so a rename is carried over to every holder. */
export async function updateStatus(id, body) {
  const status = await findByIdOr404(Status, id, 'Status');
  const previousName = status.name;
  status.set(await validate(body, status));
  await status.save();
  if (previousName !== status.name) {
    await Employee.updateMany({ status: previousName }, { status: status.name });
  }
  return status;
}

export async function deleteStatus(id) {
  const status = await findByIdOr404(Status, id, 'Status');
  if (PROTECTED_STATUS_NAMES.includes(status.name)) throw conflict(`"${status.name}" is built in and can't be deleted.`);
  if (await Employee.exists({ status: status.name })) throw conflict('Employees still have this status.');
  await status.deleteOne();
}
