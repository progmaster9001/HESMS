import { ADMIN_ROLE, BLANK_SIGNATORY_PREFIX, activeStanding, blankSignatoryPosition, scheduleSignatorySlots } from '../lib/domain.js';
import { badRequest, forbidden, notFound, validationError } from '../lib/httpErrors.js';
import { Checker, isObjectId, isValidDate, toObjectId } from '../lib/validation.js';
import { Department, Employee, Position, Preset, Schedule, ScheduleVersion, Shift, ShiftCode, Status } from '../models/index.js';
import { assertInScope, findByIdOr404, isTaken } from './common.js';
import { getSettings } from './settingsService.js';
import { buildEmployeeLines, buildSignatoryLines } from '../lib/scheduleLines.js';

/**
 * Schedules (a department's roster for one half-month period) and the shifts assigned within
 * them. Rules enforced here — the frontend checks most of them too, but only these are binding:
 *   - a schedule name is unique within its period (other periods may reuse it)
 *   - an employee is on at most one schedule per period
 *   - a roster holds only the department's (or its sub-departments') schedulable employees
 *   - signatories from the roster's department, in a position that can sign: as many as the lines
 *     Print Settings leaves for each schedule (2–4), none of them a standing signatory
 *   - shifts stay inside the schedule's period and roster, use existing codes, and never push
 *     anyone past their leave credits
 *   - a past month's schedules (before the current month) are locked: only Admins and users
 *     allowed to unlock past schedules may change or delete them, and only Admins may create one
 *   - the signature lines are fixed when a schedule is made (and when its Signatories are saved),
 *     and each employee's row (ID, name, position) when they're put on it: names, positions and
 *     Print Settings changed afterwards don't change them
 */

const pad = (n) => String(n).padStart(2, '0');
const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();

/** First and last calendar date of a period: 1 = days 1–15, 2 = 16–end of month. */
export function periodRange({ year, month, period }) {
  const start = period === 2 ? 16 : 1;
  const end = period === 2 ? daysInMonth(year, month) : 15;
  return { from: `${year}-${pad(month + 1)}-${pad(start)}`, to: `${year}-${pad(month + 1)}-${pad(end)}` };
}

const periodKey = (s) => ({ year: s.year, month: s.month, period: s.period });

/**
 * The signature lines for a schedule of this period with these signatories, as they'd print today
 * (see lib/scheduleLines.js) — to be kept on the schedule.
 */
/** These employees' rows (in this order) for a schedule of this period, as they'd print today. */
export async function employeeLinesFor(period, employeeIds = []) {
  const ids = employeeIds.map(String).filter(isObjectId);
  if (ids.length === 0) return [];
  const [found, positions, print] = await Promise.all([
    Employee.find({ _id: { $in: ids } }, { idNo: 1, firstName: 1, middleName: 1, lastName: 1, nameSuffix: 1, name: 1, position: 1, positionHistory: 1 }).lean(),
    Position.find({}, { name: 1, suffix: 1 }).lean(),
    getSettings('print'),
  ]);
  const byId = new Map(found.map((e) => [String(e._id), e]));
  const employees = ids.map((id) => byId.get(id)).filter(Boolean);
  return buildEmployeeLines({ employees, positions, print, asOfDateKey: periodRange(period).to });
}

/**
 * The rows for a roster (in its order): the ones the schedule already keeps stay as they are; anyone
 * new gets theirs as of today.
 */
async function rosterLines(schedule, employeeIds) {
  const kept = new Map((schedule.employeeLines ?? []).map((line) => [line.employeeId, line.toObject?.() ?? line]));
  const added = await employeeLinesFor(schedule, employeeIds.filter((id) => !kept.has(String(id))));
  const addedById = new Map(added.map((line) => [line.employeeId, line]));
  return employeeIds.map((id) => kept.get(String(id)) ?? addedById.get(String(id))).filter(Boolean);
}

export async function signatoryLinesFor(period, signatoryIds = []) {
  const print = await getSettings('print');
  const standingIds = (print.standingSignatories ?? []).filter((s) => !s.custom && s.employeeId).map((s) => s.employeeId);
  const ids = [...signatoryIds, ...standingIds].map(String).filter(isObjectId);
  const [employees, positions] = await Promise.all([
    Employee.find({ _id: { $in: ids } }, { firstName: 1, middleName: 1, lastName: 1, nameSuffix: 1, name: 1, position: 1, positionHistory: 1 }).lean(),
    Position.find({}, { name: 1, suffix: 1 }).lean(),
  ]);
  return buildSignatoryLines({ signatoryIds, employees, positions, print, asOfDateKey: periodRange(period).to });
}

/** True for a month before the current one (the server's calendar). */
export function isPastMonth({ year, month }, today = new Date()) {
  return year * 12 + month < today.getFullYear() * 12 + today.getMonth();
}

/** Admins, and users ticked "Can unlock past schedules" on the Users page. */
export const canUnlockPastSchedules = (user) => user?.role === ADMIN_ROLE || Boolean(user?.canUnlockPastSchedules);

/** A new schedule for a past month: Admins only. */
function assertCanCreateInPeriod(period, user) {
  if (isPastMonth(period) && user?.role !== ADMIN_ROLE) {
    throw forbidden("Only an Admin can create a schedule for a past month.");
  }
}

function assertCanChangePeriod(period, user) {
  if (isPastMonth(period) && !canUnlockPastSchedules(user)) {
    throw forbidden("Past months' schedules are locked, and you aren't allowed to unlock them.");
  }
}

/** Department ids a schedule/preset for `departmentId` covers: itself plus its sub-departments. */
async function departmentFamily(departmentId) {
  const subs = await Department.find({ parentId: departmentId }, { _id: 1 }).lean();
  return [String(departmentId), ...subs.map((d) => String(d._id))];
}

/**
 * The departments a schedule/preset covers: its sub-departments when it names some
 * (`subDepartmentIds`), else its department with its sub-departments.
 */
const coveredDepartments = ({ departmentId, subDepartmentIds }) =>
  subDepartmentIds?.length ? Promise.resolve(subDepartmentIds.map(String)) : departmentFamily(departmentId);

/** A schedule's/preset's departments are the user's: its sub-departments when it names some, else its department. */
function assertCoveredInScope(scope, { departmentId, subDepartmentIds }, message) {
  if (subDepartmentIds?.length) subDepartmentIds.forEach((id) => assertInScope(scope, id, message));
  else assertInScope(scope, departmentId, message);
}

/**
 * The department a new schedule/preset is for (`body.departmentId`) and, optionally, several of its
 * sub-departments (`body.subDepartmentIds`). Tidied: a single sub-department is that department
 * on its own, and all of them are the whole department. Returns { departmentId, subDepartmentIds },
 * or records what's wrong in `check`.
 */
async function checkDepartments(check, body, requiredMessage) {
  const departmentId = check.id(body.departmentId, 'departmentId', { required: true, requiredMessage });
  const subIds = [...new Set(check.ids(body.subDepartmentIds, 'subDepartmentIds'))];
  check.done('Unable to save.');
  const department = await Department.findById(departmentId).lean();
  if (!department) {
    check.error('departmentId', requiredMessage);
    return { departmentId, subDepartmentIds: [], department: null };
  }
  if (subIds.length === 0) return { departmentId, subDepartmentIds: [], department };
  const subs = (await Department.find({ parentId: departmentId }, { _id: 1, name: 1 }).lean()).map((d) => String(d._id));
  if (subIds.some((id) => !subs.includes(id))) {
    check.error('subDepartmentIds', `Choose sub-departments of ${department.name}.`);
    return { departmentId, subDepartmentIds: [], department };
  }
  if (subIds.length === 1) {
    const only = await Department.findById(subIds[0]).lean();
    return { departmentId: subIds[0], subDepartmentIds: [], department: only };
  }
  if (subIds.length === subs.length) return { departmentId, subDepartmentIds: [], department };
  return { departmentId, subDepartmentIds: subs.filter((id) => subIds.includes(id)), department };
}

/* ---------- department scope on reads ---------- */

/** Ids of the employees inside `scope` (call only with a non-null scope). */
async function employeesInScope(scope) {
  const rows = await Employee.find({ departmentId: { $in: [...scope] } }, { _id: 1 }).lean();
  return rows.map((r) => r._id);
}

/**
 * A department-limited user sees a schedule if it belongs to one of their departments OR rosters
 * any of their employees (e.g. a whole-Nursing schedule that includes their ICU staff).
 */
async function scheduleScopeFilter(scope) {
  if (!scope) return {};
  return {
    $or: [
      { departmentId: { $in: [...scope] } },
      { subDepartmentIds: { $in: [...scope] } },
      { employeeIds: { $in: await employeesInScope(scope) } },
    ],
  };
}

/* ---------- shifts ---------- */

/** GET /shifts — flat entries, optionally limited to a date range and/or one employee; only the user's departments' employees when they're limited. */
export async function listShifts(query, scope = null) {
  const fields = {};
  const filter = {};
  for (const key of ['from', 'to']) {
    if (query[key] === undefined) continue;
    if (!isValidDate(query[key])) fields[key] = 'Must be a date as YYYY-MM-DD.';
    else filter.date = { ...filter.date, [key === 'from' ? '$gte' : '$lte']: query[key] };
  }
  if (query.employeeId !== undefined) {
    if (!isObjectId(query.employeeId)) fields.employeeId = 'Must be an employee id.';
    else filter.employeeId = query.employeeId;
  }
  if (Object.keys(fields).length > 0) throw badRequest('Invalid shift filters.', fields);
  if (scope) filter.employeeId = { ...(filter.employeeId && { $eq: filter.employeeId }), $in: await employeesInScope(scope) };

  const shifts = await Shift.find(filter, { employeeId: 1, date: 1, code: 1 }).sort({ date: 1, employeeId: 1 }).lean();
  return shifts.map((s) => ({ employeeId: String(s.employeeId), date: s.date, code: s.code }));
}

/* ---------- schedules ---------- */

export async function listSchedules(query, scope = null) {
  const filter = {};
  const fields = {};
  for (const [key, min, max] of [['year', 2000, 2100], ['month', 0, 11], ['period', 1, 2]]) {
    if (query[key] === undefined) continue;
    const n = /^\d+$/.test(String(query[key])) ? Number(query[key]) : NaN;
    if (!(n >= min && n <= max)) fields[key] = `Must be a whole number from ${min} to ${max}.`;
    else filter[key] = n;
  }
  if (query.departmentId !== undefined) {
    if (!isObjectId(query.departmentId)) fields.departmentId = 'Must be a department id.';
    else filter.departmentId = query.departmentId;
  }
  if (Object.keys(fields).length > 0) throw badRequest('Invalid schedule filters.', fields);
  const schedules = await Schedule.find({ ...filter, ...(await scheduleScopeFilter(scope)) }).sort({ createdAt: 1, _id: 1 });
  // Made before the creator was kept on the schedule: whoever its "created" version names.
  const unnamed = schedules.filter((s) => !s.createdBy?.name);
  if (unnamed.length > 0) {
    const created = await ScheduleVersion.find({ scheduleId: { $in: unnamed.map((s) => s._id) }, action: 'created' }, { scheduleId: 1, by: 1 }).lean();
    const byId = new Map(created.map((v) => [String(v.scheduleId), v.by]));
    for (const schedule of unnamed) {
      const by = byId.get(String(schedule._id));
      if (by?.name) schedule.createdBy = by;
    }
  }
  return schedules;
}

/** The schedule for writes (callers check scope against its department themselves). */
const getSchedule = (id) => findByIdOr404(Schedule, id, 'Schedule');

/** GET /schedules/:id — 403 for a department-limited user it isn't visible to. */
export async function readSchedule(id, scope = null) {
  const schedule = await getSchedule(id);
  if (scope && !(await Schedule.exists({ _id: schedule._id, ...(await scheduleScopeFilter(scope)) }))) {
    throw forbidden('This schedule belongs to a department you are not assigned to.');
  }
  return schedule;
}

/**
 * Who may be on a schedule/preset (and sign it): the employees of the departments it covers, and
 * those of other departments set to be scheduled in one of them too (their form's Scheduling
 * departments). Only statuses included in scheduling.
 */
async function schedulableMembers(record) {
  const family = await coveredDepartments(record);
  const excludedStatuses = (await Status.find({ includedInScheduling: false }, { name: 1 }).lean()).map((s) => s.name);
  const members = await Employee.find(
    { $or: [{ departmentId: { $in: family } }, { scheduleDepartmentIds: { $in: family } }], status: { $nin: excludedStatuses } },
    { _id: 1, name: 1, position: 1 }
  ).lean();
  return new Map(members.map((e) => [String(e._id), e]));
}

/**
 * Signatories: roster-department members whose position can sign — at most the lines left after
 * Print Settings' standing signatories and the approver — and none of the standing ones (they
 * already sign every schedule).
 */
/**
 * A schedule's or preset's signatories as sent (`body.signatoryIds`): employee ids and blank-name
 * entries ("position:<name>", BLANK_SIGNATORY_PREFIX), in order. Shape only — checkSignatories
 * checks who and which positions.
 */
function signatoryEntries(check, value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    check.error('signatoryIds', 'Must be a list.');
    return [];
  }
  const entries = [];
  for (const raw of value) {
    const position = blankSignatoryPosition(raw);
    if (position !== null && position.trim()) entries.push(BLANK_SIGNATORY_PREFIX + position.trim());
    else if (isObjectId(raw)) entries.push(String(raw));
    else {
      check.error('signatoryIds', 'Choose the signatories from the list.');
      return [];
    }
  }
  return entries;
}

/** As stored: people as ObjectIds (so an employee's removal finds them), blanks as their strings. */
const storedSignatories = (entries) => entries.map((entry) => (blankSignatoryPosition(entry) !== null ? entry : toObjectId(entry)));

async function checkSignatories(check, signatoryIds, members) {
  const print = await getSettings('print');
  const slots = scheduleSignatorySlots(print);
  if (signatoryIds.length > slots) return check.error('signatoryIds', `Choose at most ${slots} signatories.`);
  const people = signatoryIds.filter((id) => blankSignatoryPosition(id) === null);
  if (new Set(people).size !== people.length) return check.error('signatoryIds', 'Someone is chosen twice.');
  const standing = new Set(activeStanding(print).filter((s) => !s.custom).map((s) => s.employeeId));
  if (people.some((id) => standing.has(id))) {
    return check.error('signatoryIds', 'Someone chosen already signs every schedule (Print Settings).');
  }
  const signing = new Set((await Position.find({ canSign: true }, { name: 1 }).lean()).map((p) => p.name));
  for (const id of signatoryIds) {
    const position = blankSignatoryPosition(id);
    if (position !== null) {
      if (!signing.has(position)) return check.error('signatoryIds', 'A blank signatory needs a position that can sign.');
      continue;
    }
    const member = members.get(id);
    if (!member || !signing.has(member.position)) {
      return check.error('signatoryIds', 'Signatories must be from this department and in a position that can sign.');
    }
  }
}

export async function createSchedule(body, scope, user) {
  const check = new Checker();
  const year = check.number(body.year, 'year', { required: true, integer: true, min: 2000, max: 2100 });
  const month = check.number(body.month, 'month', { required: true, integer: true, min: 0, max: 11 });
  const period = check.oneOf(body.period, 'period', [1, 2], { fallback: 1, message: 'Choose period 1 or 2.' });
  let name = check.string(body.name, 'name', { max: 120 });
  const employeeIds = check.ids(body.employeeIds, 'employeeIds');
  const signatoryIds = signatoryEntries(check, body.signatoryIds);
  const resetShiftsFor = check.ids(body.resetShiftsFor, 'resetShiftsFor');
  check.done('Unable to create schedule.');

  const { departmentId, subDepartmentIds, department } = await checkDepartments(check, body, 'Choose a department');
  check.done('Unable to create schedule.');
  assertCoveredInScope(scope, { departmentId, subDepartmentIds }, 'You can only create schedules for your assigned departments.');
  assertCanCreateInPeriod({ year, month }, user);
  name ||= department.name;

  const members = await schedulableMembers({ departmentId, subDepartmentIds });
  const othersThisPeriod = await Schedule.find({ year, month, period }, { employeeIds: 1 }).lean();
  const takenElsewhere = new Set(othersThisPeriod.flatMap((s) => s.employeeIds.map(String)));

  if (await isTaken(Schedule, 'name', name, { extra: { year, month, period } })) {
    check.error('name', `A schedule named "${name}" already exists in this half — enter a different name.`);
  }
  if (employeeIds.length === 0) check.error('employeeIds', 'Choose at least one employee.');
  else if (employeeIds.some((id) => !members.has(id))) check.error('employeeIds', "Only this department's schedulable employees can be on its schedule.");
  else if (employeeIds.some((id) => takenElsewhere.has(id))) check.error('employeeIds', 'Some of these employees are already in another schedule for this half.');
  await checkSignatories(check, signatoryIds, members);
  check.done('Unable to create schedule.');

  const signatories = await signatoryLinesFor({ year, month, period }, signatoryIds);
  const employeeLines = await employeeLinesFor({ year, month, period }, employeeIds);
  const schedule = await Schedule.create({
    departmentId, subDepartmentIds, year, month, period, name, employeeIds, signatoryIds: storedSignatories(signatoryIds), signatories, employeeLines,
    createdBy: { id: user?._id ?? null, name: user?.name || user?.username || '' },
  });

  // A new schedule starts blank: clear the period's leftover shifts for every candidate the
  // dialog considered — but only this department's members who aren't on another schedule
  // this period (never someone else's roster).
  const resettable = resetShiftsFor.filter((id) => members.has(id) && !takenElsewhere.has(id));
  if (resettable.length > 0) {
    const { from, to } = periodRange({ year, month, period });
    await Shift.deleteMany({ employeeId: { $in: resettable }, date: { $gte: from, $lte: to } });
  }
  await fillWeekendShifts({ year, month, period }, employeeIds);
  await recordScheduleVersion(schedule, user, 'created');
  return schedule;
}

/**
 * A new schedule's weekend shifts: for each employee whose position sets weekend days and a shift
 * (Employee Management › Positions) — and who has that shift code, or it's for their department
 * (or its main department) — that shift on those days of the period. Only days with nothing on
 * them yet are filled.
 */
async function fillWeekendShifts(period, employeeIds) {
  if (employeeIds.length === 0) return;
  const positions = await Position.find({ weekendShiftCodeId: { $ne: null }, 'weekendDays.0': { $exists: true } }).lean();
  if (positions.length === 0) return;
  const [employees, codes] = await Promise.all([
    Employee.find({ _id: { $in: employeeIds }, position: { $in: positions.map((p) => p.name) } }, { position: 1, shiftCodeIds: 1, departmentId: 1 }).lean(),
    ShiftCode.find({ _id: { $in: positions.map((p) => p.weekendShiftCodeId) } }, { code: 1, departmentIds: 1 }).lean(),
  ]);
  const parentOf = new Map((await Department.find({}, { parentId: 1 }).lean()).map((d) => [String(d._id), String(d.parentId ?? '')]));
  // Whether a code is for the employee's department, or the main department it's under.
  const forDepartment = (shiftCode, employee) => {
    const ids = (shiftCode.departmentIds ?? []).map(String);
    const own = String(employee.departmentId ?? '');
    return Boolean(own) && (ids.includes(own) || ids.includes(parentOf.get(own) ?? ''));
  };
  const codeById = new Map(codes.map((c) => [String(c._id), c]));
  const positionOf = new Map(positions.map((p) => [p.name, p]));
  const { from, to } = periodRange(period);
  const dates = [];
  for (let day = Number(from.slice(8)); day <= Number(to.slice(8)); day += 1) {
    const weekday = new Date(Date.UTC(period.year, period.month, day)).getUTCDay();
    if (weekday === 0 || weekday === 6) dates.push({ date: `${from.slice(0, 8)}${pad(day)}`, day: weekday === 6 ? 'sat' : 'sun' });
  }
  const writes = employees.flatMap((employee) => {
    const position = positionOf.get(employee.position);
    const codeId = String(position.weekendShiftCodeId);
    const shiftCode = codeById.get(codeId);
    const code = shiftCode?.code;
    if (!code || !(forDepartment(shiftCode, employee) || (employee.shiftCodeIds ?? []).some((id) => String(id) === codeId))) return [];
    return dates
      .filter(({ day }) => position.weekendDays.includes(day))
      .map(({ date }) => ({
        updateOne: {
          filter: { employeeId: employee._id, date },
          update: { $setOnInsert: { employeeId: employee._id, date, code } },
          upsert: true,
        },
      }));
  });
  if (writes.length > 0) await Shift.bulkWrite(writes, { ordered: false });
}

/**
 * PUT /schedules/:id/shifts — replaces every shift of the roster within the schedule's period.
 * Leave-consuming shifts are saved even past someone's leave credits: their balance simply goes
 * negative (Home's "Leave credits exceeded" card shows who is over).
 */
export async function saveScheduleShifts(id, body, scope, user) {
  const schedule = await getSchedule(id);
  assertCoveredInScope(scope, schedule, 'This schedule belongs to a department you are not assigned to.');
  assertCanChangePeriod(schedule, user);

  const range = periodRange(periodKey(schedule));
  const roster = new Set(schedule.employeeIds.map(String));
  const knownCodes = new Set((await ShiftCode.find({}, { code: 1 }).lean()).map((s) => s.code));

  const check = new Checker();
  const seen = new Set();
  const entries = check.array(body.shifts, 'shifts', { max: Math.max(roster.size, 1) * 16 }).map((raw, i) => {
    const item = check.object(raw, `shifts.${i}`);
    const entry = {
      employeeId: check.id(item.employeeId, `shifts.${i}.employeeId`, { required: true }),
      date: check.date(item.date, `shifts.${i}.date`, { required: true }),
      code: check.string(item.code, `shifts.${i}.code`, { required: true, max: 12 }),
    };
    const key = `${entry.employeeId}|${entry.date}`;
    if (entry.employeeId && !roster.has(entry.employeeId)) check.error('shifts', 'A shift is for someone who is not on this schedule.');
    else if (entry.date && (entry.date < range.from || entry.date > range.to)) check.error('shifts', `Shifts must fall within ${range.from} – ${range.to}.`);
    else if (entry.code && !knownCodes.has(entry.code)) check.error('shifts', `"${entry.code}" is not a shift code.`);
    else if (seen.has(key)) check.error('shifts', 'Each employee can have only one shift per day.');
    seen.add(key);
    return entry;
  });
  check.done('Unable to save schedule.');

  // Upsert the new set first, then remove whatever the roster had in the period that isn't in it,
  // so a failure part-way never leaves the period emptier than either version.
  if (entries.length > 0) {
    await Shift.bulkWrite(
      entries.map((e) => ({
        updateOne: { filter: { employeeId: e.employeeId, date: e.date }, update: { $set: { code: e.code } }, upsert: true },
      })),
      { ordered: false }
    );
  }
  const keep = entries.map((e) => ({ employeeId: e.employeeId, date: e.date }));
  await Shift.deleteMany({
    employeeId: { $in: schedule.employeeIds },
    date: { $gte: range.from, $lte: range.to },
    ...(keep.length > 0 && { $nor: keep }),
  });
  // Saved now (the printout's "Date updated"), and kept in its version history.
  await Schedule.updateOne({ _id: schedule._id }, { $set: { updatedAt: new Date() } }, { timestamps: false });
  await recordScheduleVersion(schedule, user);
  return entries;
}

/**
 * PUT /schedules/:id — the schedule's editable details after creation: its name (when given; unique
 * in its half, like a new one's), its signatories (same rules
 * as when creating it), its notes, and — when given — its roster (`employeeIds`) and whether the
 * printout shows positions (`showPositions`: null = as Print Settings says, or true / false).
 * Locked for a past month like its shifts.
 *
 * The roster follows creation's rules: at least one employee, the department's schedulable staff
 * (anyone already on it may stay), nobody on another schedule this period. Whoever is taken off
 * loses their shifts in this period, and whoever is added starts with none there.
 */
export async function updateSchedule(id, body, scope, user) {
  const schedule = await getSchedule(id);
  assertCoveredInScope(scope, schedule, 'This schedule belongs to a department you are not assigned to.');
  assertCanChangePeriod(schedule, user);

  const check = new Checker();
  const signatoryIds = signatoryEntries(check, body.signatoryIds);
  const notes = check.string(body.notes, 'notes', { max: 1000 });
  const name = body.name === undefined ? null : check.string(body.name, 'name', { required: true, max: 120, requiredMessage: 'Enter a name.' });
  const employeeIds = body.employeeIds === undefined ? null : check.ids(body.employeeIds, 'employeeIds');
  let showPositions = schedule.showPositions ?? null;
  if (body.showPositions === null) showPositions = null;
  else if (body.showPositions !== undefined) showPositions = check.boolean(body.showPositions, 'showPositions', true);
  check.done('Unable to save schedule.');

  const members = await schedulableMembers(schedule);
  // The signatories are only checked — and their lines worked out again — when they're picked again
  // (`refreshSignatories`, the Signatories dialog) or changed: saving notes or the roster keeps the
  // lines the schedule was made with, even if someone has since moved.
  const savedIds = (schedule.signatoryIds ?? []).map(String);
  const signatoriesChanged =
    body.refreshSignatories === true || signatoryIds.length !== savedIds.length || signatoryIds.some((id, i) => id !== savedIds[i]);
  if (signatoriesChanged) await checkSignatories(check, signatoryIds, members);
  // Taking every row again ("Update names & positions") is for Admins only.
  const refreshRows = body.refreshEmployeeLines === true;
  if (refreshRows && user?.role !== ADMIN_ROLE) throw forbidden('Only Admins can update the names and positions on a schedule.');

  if (name && (await isTaken(Schedule, 'name', name, { excludeId: schedule._id, extra: { year: schedule.year, month: schedule.month, period: schedule.period } }))) {
    check.error('name', `A schedule named "${name}" already exists in this half — enter a different name.`);
  }

  const current = new Set(schedule.employeeIds.map(String));
  let removed = [];
  let added = [];
  if (employeeIds) {
    const others = await Schedule.find(
      { _id: { $ne: schedule._id }, year: schedule.year, month: schedule.month, period: schedule.period },
      { employeeIds: 1 }
    ).lean();
    const takenElsewhere = new Set(others.flatMap((s) => s.employeeIds.map(String)));
    if (employeeIds.length === 0) check.error('employeeIds', 'Keep at least one employee on the schedule.');
    else if (employeeIds.some((e) => !current.has(e) && !members.has(e))) check.error('employeeIds', "Only this department's schedulable employees can be on its schedule.");
    else if (employeeIds.some((e) => takenElsewhere.has(e))) check.error('employeeIds', 'Some of these employees are already in another schedule for this half.');
    removed = [...current].filter((e) => !employeeIds.includes(e));
    added = employeeIds.filter((e) => !current.has(e));
  }
  check.done('Unable to save schedule.');

  schedule.set({ signatoryIds: storedSignatories(signatoryIds), notes, showPositions, ...(name && { name }), ...(employeeIds && { employeeIds }) });
  // "Update names & positions" takes the signatories' names and positions again too.
  if (signatoriesChanged || refreshRows || !schedule.signatories) schedule.signatories = await signatoryLinesFor(schedule, signatoryIds);
  if (refreshRows) schedule.employeeLines = await employeeLinesFor(schedule, schedule.employeeIds.map(String));
  else if (employeeIds || !schedule.employeeLines) schedule.employeeLines = await rosterLines(schedule, schedule.employeeIds.map(String));
  await schedule.save();
  const changed = [...removed, ...added];
  if (changed.length > 0) {
    const { from, to } = periodRange(schedule);
    await Shift.deleteMany({ employeeId: { $in: changed.map(toObjectId) }, date: { $gte: from, $lte: to } });
  }
  await recordScheduleVersion(schedule, user);
  return schedule;
}

/** Deletes the schedule and clears its roster's shifts within its period. */
export async function deleteSchedule(id, scope, user) {
  const schedule = await getSchedule(id);
  assertCoveredInScope(scope, schedule, 'This schedule belongs to a department you are not assigned to.');
  assertCanChangePeriod(schedule, user);
  const range = periodRange(periodKey(schedule));
  await Shift.deleteMany({ employeeId: { $in: schedule.employeeIds }, date: { $gte: range.from, $lte: range.to } });
  await ScheduleVersion.deleteMany({ scheduleId: schedule._id });
  await schedule.deleteOne();
}

/* ---------- version history ---------- */

// Saves by the same person this close together are one version: the page's Save sends a changed
// roster, then the shifts.
const VERSION_MERGE_MS = 30 * 1000;

/** The schedule as it stands: name, roster, signatories, notes and its roster's shifts in its period. */
async function scheduleSnapshot(schedule) {
  const { from, to } = periodRange(periodKey(schedule));
  const shifts = await Shift.find({ employeeId: { $in: schedule.employeeIds }, date: { $gte: from, $lte: to } }, { employeeId: 1, date: 1, code: 1 })
    .sort({ employeeId: 1, date: 1 })
    .lean();
  return {
    name: schedule.name ?? '',
    employeeIds: schedule.employeeIds.map(String),
    signatoryIds: (schedule.signatoryIds ?? []).map(String),
    notes: schedule.notes ?? '',
    shifts: shifts.map((s) => ({ employeeId: String(s.employeeId), date: s.date, code: s.code })),
  };
}

/** What changed from one snapshot to the next, as short lines ("3 shifts changed", "Added Ana Reyes"). */
async function describeChanges(before, after) {
  if (!before) return [];
  const lines = [];
  if (before.name !== after.name) lines.push(`Renamed "${before.name}" to "${after.name}"`);
  const added = after.employeeIds.filter((id) => !before.employeeIds.includes(id));
  const removed = before.employeeIds.filter((id) => !after.employeeIds.includes(id));
  if (added.length > 0 || removed.length > 0) {
    const people = await Employee.find({ _id: { $in: [...added, ...removed].filter(isObjectId) } }, { firstName: 1, lastName: 1 }).lean();
    const nameOf = new Map(people.map((e) => [String(e._id), `${e.firstName} ${e.lastName}`.trim()]));
    const list = (ids) => ids.map((id) => nameOf.get(id) ?? 'a former employee').join(', ');
    if (added.length > 0) lines.push(`Added ${list(added)}`);
    if (removed.length > 0) lines.push(`Removed ${list(removed)}`);
  } else if (before.employeeIds.join() !== after.employeeIds.join()) {
    lines.push('Employees reordered');
  }
  const keyOf = (s) => `${s.employeeId}|${s.date}`;
  const was = new Map(before.shifts.map((s) => [keyOf(s), s.code]));
  const now = new Map(after.shifts.map((s) => [keyOf(s), s.code]));
  let changed = 0;
  for (const key of new Set([...was.keys(), ...now.keys()])) if (was.get(key) !== now.get(key)) changed += 1;
  if (changed > 0) lines.push(`${changed} ${changed === 1 ? 'shift' : 'shifts'} changed`);
  if (before.signatoryIds.join() !== after.signatoryIds.join()) lines.push('Signatories changed');
  if (before.notes !== after.notes) lines.push('Notes changed');
  return lines;
}

/**
 * Keeps the schedule as it now stands in its version history: who saved it and what changed from
 * the version before. A save that changed nothing adds none; one by the same person moments after
 * their last (VERSION_MERGE_MS) updates that version instead.
 */
export async function recordScheduleVersion(schedule, user, action = 'saved', now = new Date()) {
  const snapshot = await scheduleSnapshot(schedule);
  const by = { id: user?._id ?? null, name: user?.name || user?.username || '' };
  const [latest, previous] = await ScheduleVersion.find({ scheduleId: schedule._id }).sort({ number: -1 }).limit(2);
  const sameAuthor = latest && String(latest.by?.id ?? '') === String(by.id ?? '');
  if (action === 'saved' && latest?.action === 'saved' && sameAuthor && now - latest.at < VERSION_MERGE_MS) {
    latest.set({ at: now, snapshot, changes: await describeChanges(previous?.toObject().snapshot ?? null, snapshot) });
    return latest.save();
  }
  if (action === 'saved' && latest) {
    const changes = await describeChanges(latest.toObject().snapshot, snapshot);
    if (changes.length === 0) return latest;
    return ScheduleVersion.create({ scheduleId: schedule._id, number: latest.number + 1, at: now, by, action, changes, snapshot });
  }
  // Created — or the first save of a schedule made before the history was kept.
  return ScheduleVersion.create({ scheduleId: schedule._id, number: (latest?.number ?? 0) + 1, at: now, by, action, changes: [], snapshot });
}

/** GET /schedules/:id/versions — its versions, newest first, without their snapshots. */
export async function listScheduleVersions(id, scope = null) {
  const schedule = await readSchedule(id, scope);
  return ScheduleVersion.find({ scheduleId: schedule._id }, { snapshot: 0 }).sort({ number: -1 });
}

/** GET /schedules/:id/versions/:versionId — one version, with the schedule as it then stood. */
export async function readScheduleVersion(id, versionId, scope = null) {
  const schedule = await readSchedule(id, scope);
  const version = await findByIdOr404(ScheduleVersion, versionId, 'Version');
  if (String(version.scheduleId) !== String(schedule._id)) throw notFound('Version');
  return version;
}

/* ---------- presets ---------- */

export const listPresets = (scope = null) =>
  Preset.find(scope ? { $or: [{ departmentId: { $in: [...scope] } }, { subDepartmentIds: { $in: [...scope] } }] } : {}).sort({
    createdAt: 1,
    _id: 1,
  });

async function validatePreset(body, scope) {
  const check = new Checker();
  const fields = {
    name: check.string(body.name, 'name', { required: true, max: 120, requiredMessage: 'Enter a preset name.' }),
    employeeIds: check.ids(body.employeeIds, 'employeeIds'),
    signatoryIds: signatoryEntries(check, body.signatoryIds),
  };
  check.done('Unable to save preset.');
  const { departmentId, subDepartmentIds, department } = await checkDepartments(check, body, 'Choose a department.');
  if (!department) throw validationError({ departmentId: 'Choose a department.' }, 'Unable to save preset.');
  check.done('Unable to save preset.');
  Object.assign(fields, { departmentId, subDepartmentIds });
  assertCoveredInScope(scope, fields, 'You can only save presets for your assigned departments.');

  const members = await schedulableMembers(fields);
  if (fields.employeeIds.length === 0) check.error('employeeIds', 'Choose at least one employee.');
  else if (fields.employeeIds.some((id) => !members.has(id))) check.error('employeeIds', "Only this department's schedulable employees can be in its preset.");
  await checkSignatories(check, fields.signatoryIds, members);
  check.done('Unable to save preset.');
  return { ...fields, signatoryIds: storedSignatories(fields.signatoryIds) };
}

export async function createPreset(body, scope) {
  return Preset.create(await validatePreset(body, scope));
}

export async function updatePreset(id, body, scope) {
  const preset = await findByIdOr404(Preset, id, 'Preset');
  assertCoveredInScope(scope, preset, 'This preset belongs to a department you are not assigned to.');
  preset.set(await validatePreset(body, scope));
  return preset.save();
}

export async function deletePreset(id, scope) {
  const preset = await findByIdOr404(Preset, id, 'Preset');
  assertCoveredInScope(scope, preset, 'This preset belongs to a department you are not assigned to.');
  await preset.deleteOne();
}
