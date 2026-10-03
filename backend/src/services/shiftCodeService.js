import { SHIFT_GROUPS, SHIFT_PERIODS } from '../lib/domain.js';
import { Checker } from '../lib/validation.js';
import { Department, ShiftCode } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

export const listShiftCodes = () => ShiftCode.find().sort({ createdAt: 1, _id: 1 });

async function validate(body, current) {
  const check = new Checker();
  const ranges = check.array(body.ranges, 'ranges', { max: 10 }).map((range, i) => {
    const item = check.object(range, `ranges.${i}`);
    return {
      id: check.string(item.id, `ranges.${i}.id`, { required: true, max: 60 }),
      start: check.time(item.start, `ranges.${i}.start`),
      end: check.time(item.end, `ranges.${i}.end`),
    };
  });
  const fields = {
    name: check.string(body.name, 'name', { required: true, max: 100, requiredMessage: 'Enter a name' }),
    code: check.string(body.code, 'code', { required: true, max: 12, requiredMessage: 'Enter a code' }).toUpperCase(),
    background: check.color(body.background, 'background', '#ffffff'),
    color: check.color(body.color, 'color', '#000000'),
    group: check.oneOf(body.group, 'group', SHIFT_GROUPS, { fallback: '' }),
    period: check.oneOf(body.period, 'period', SHIFT_PERIODS, { fallback: '' }),
    isHoliday: check.boolean(body.isHoliday, 'isHoliday'),
    consumesLeaveCredit: check.boolean(body.consumesLeaveCredit, 'consumesLeaveCredit'),
    value: check.number(body.value, 'value', { min: 0, max: 10, fallback: 1, message: 'Enter a value from 0 to 10.' }),
    ranges,
    departments: check.ids(body.departments, 'departments'),
  };
  check.done('Unable to save shift code.');

  if (await isTaken(ShiftCode, 'code', fields.code, { excludeId: current?._id })) check.error('code', 'Code already in use');
  // Shift codes are assigned to MAIN departments only; sub-departments inherit them.
  const mains = await Department.countDocuments({ _id: { $in: fields.departments }, parentId: null });
  if (mains !== fields.departments.length) check.error('departments', 'Choose existing main departments only.');
  check.done('Unable to save shift code.');
  return fields;
}

export async function createShiftCode(body) {
  return ShiftCode.create(await validate(body, null));
}

export async function updateShiftCode(id, body) {
  const shiftCode = await findByIdOr404(ShiftCode, id, 'Shift code');
  shiftCode.set(await validate(body, shiftCode));
  return shiftCode.save();
}

/** Shifts already recorded with this code keep it (history isn't rewritten). */
export async function deleteShiftCode(id) {
  const shiftCode = await findByIdOr404(ShiftCode, id, 'Shift code');
  await shiftCode.deleteOne();
}
