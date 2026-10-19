import { conflict } from '../lib/httpErrors.js';
import { Checker } from '../lib/validation.js';
import { AUTHORITY_LEVELS, WEEKEND_DAYS } from '../lib/domain.js';
import { Department, Employee, Position, SalaryClassification, ShiftCode } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

export const listPositions = () => Position.find().sort({ createdAt: 1, _id: 1 });

async function validate(body, current) {
  const check = new Checker();
  const fields = {
    name: check.string(body.name, 'name', { required: true, max: 100, requiredMessage: 'Enter a position name.' }),
    suffix: check.string(body.suffix, 'suffix', { max: 20 }),
    requiresLicense: check.boolean(body.requiresLicense, 'requiresLicense'),
    canSign: check.boolean(body.canSign, 'canSign'),
    authorityLevel: check.oneOf(body.authorityLevel, 'authorityLevel', AUTHORITY_LEVELS, { fallback: 'level1', message: 'Choose Head, Unit Head, Level II or Level I.' }),
    // Its departments (`departmentIds`); a single `departmentId`, as before, is taken as one.
    departmentIds:
      body.departmentIds !== undefined
        ? [...new Set(check.ids(body.departmentIds, 'departmentIds'))]
        : body.departmentId
          ? [check.id(body.departmentId, 'departmentId')].filter(Boolean)
          : [],
    salaryClassificationId: check.id(body.salaryClassificationId, 'salaryClassificationId'),
    // Weekend days (Saturday and/or Sunday) and the shift holders get on them in a new schedule.
    weekendDays: WEEKEND_DAYS.filter((day) => check.array(body.weekendDays, 'weekendDays', { max: 2 }).includes(day)),
    weekendShiftCodeId: check.id(body.weekendShiftCodeId, 'weekendShiftCodeId'),
  };
  check.done('Unable to save position.');
  if (fields.weekendDays.length === 0) fields.weekendShiftCodeId = null;
  else if (!fields.weekendShiftCodeId) check.error('weekendShiftCodeId', 'Choose the shift for the weekend days.');
  else {
    const code = await ShiftCode.findById(fields.weekendShiftCodeId, { consumesLeaveCredit: 1 }).lean();
    if (!code) check.error('weekendShiftCodeId', 'That shift code no longer exists.');
    else if (code.consumesLeaveCredit) check.error('weekendShiftCodeId', "Choose a shift that doesn't use leave credits.");
  }

  if (await isTaken(Position, 'name', fields.name, { excludeId: current?._id })) check.error('name', 'That position already exists.');
  if (fields.departmentIds.length === 0) check.error('departmentIds', 'Choose at least one department.');
  else if ((await Department.countDocuments({ _id: { $in: fields.departmentIds } })) !== fields.departmentIds.length) {
    check.error('departmentIds', 'Choose departments from the list.');
  }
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
