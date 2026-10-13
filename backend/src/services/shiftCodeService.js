import { SHIFT_GROUPS, SHIFT_PERIODS } from '../lib/domain.js';
import { Checker } from '../lib/validation.js';
import { Department, Employee, ShiftCode } from '../models/index.js';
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
    // The departments whose employees all get this code (none: only those given it one by one).
    departmentIds: [
      ...new Set(
        check
          .array(body.departmentIds, 'departmentIds', { max: 500 })
          .map((id, i) => check.id(id, `departmentIds.${i}`))
          .filter(Boolean)
          .map(String)
      ),
    ],
    value: check.number(body.value, 'value', { min: 0, max: 10, fallback: 1, message: 'Enter a value from 0 to 10.' }),
    ranges,
  };
  check.done('Unable to save shift code.');

  if (await isTaken(ShiftCode, 'code', fields.code, { excludeId: current?._id })) check.error('code', 'Code already in use');
  if (fields.departmentIds.length > 0 && (await Department.countDocuments({ _id: { $in: fields.departmentIds } })) !== fields.departmentIds.length) {
    check.error('departmentIds', 'A department picked no longer exists.');
  }
  check.done('Unable to save shift code.');
  return fields;
}

export async function createShiftCode(body) {
  return ShiftCode.create(await validate(body, null));
}

export async function updateShiftCode(id, body) {
  const shiftCode = await findByIdOr404(ShiftCode, id, 'Shift code');
  shiftCode.set(await validate(body, shiftCode));
  await shiftCode.save();
  await syncEmployeeRanges(shiftCode);
  return shiftCode;
}

/**
 * Keeps employees' time ranges for this code in step with its ranges: ranges that no longer exist
 * are taken off, and an employee left with none of its ranges (or who had it while it had none)
 * gets all of them, so nobody holding the code is left without a time. A new range isn't given to
 * employees who already have some of this code's ranges; that's chosen per employee.
 */
async function syncEmployeeRanges(shiftCode) {
  const rangeIds = shiftCode.ranges.map((r) => r.id);
  await Employee.updateMany(
    { 'shiftRanges.shiftCodeId': shiftCode._id },
    { $pull: { shiftRanges: { shiftCodeId: shiftCode._id, rangeId: { $nin: rangeIds } } } }
  );
  if (rangeIds.length === 0) return;
  await Employee.updateMany(
    { shiftCodeIds: shiftCode._id, 'shiftRanges.shiftCodeId': { $ne: shiftCode._id } },
    { $push: { shiftRanges: { $each: rangeIds.map((rangeId) => ({ shiftCodeId: shiftCode._id, rangeId })) } } }
  );
}

/** Shifts already recorded with this code keep it (history isn't rewritten); employees lose it. */
export async function deleteShiftCode(id) {
  const shiftCode = await findByIdOr404(ShiftCode, id, 'Shift code');
  await shiftCode.deleteOne();
  await Employee.updateMany(
    { shiftCodeIds: shiftCode._id },
    { $pull: { shiftCodeIds: shiftCode._id, shiftRanges: { shiftCodeId: shiftCode._id } } }
  );
}
