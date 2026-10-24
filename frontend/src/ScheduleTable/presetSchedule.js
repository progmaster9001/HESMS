import { isStatusSchedulable } from '../EmployeeManagement/employeeUtils';
import { blankSignatoryPosition } from './printUtilsProperties';
import {
  assignedElsewhereIds,
  coveredDepartmentIds,
  departmentFields,
  inScheduleScope,
  isSignatoryEligible,
  pickedDepartmentIds,
  scheduleContaining,
  schedulesForPeriod,
} from './scheduleUtils';

/**
 * `wanted` as a schedule name for this half: as it is, or numbered when the half already has a
 * schedule by that name ("Ward" → "Ward 2" → "Ward 3"), case and spacing aside — names are unique
 * within a half (the same rule as Create Schedule's name field).
 */
export function freeScheduleName(schedules, year, month, period, wanted) {
  const taken = new Set(schedulesForPeriod(schedules ?? {}, year, month, period).map((s) => (s.name ?? '').trim().toLowerCase()));
  const text = (wanted ?? '').trim();
  if (!text || !taken.has(text.toLowerCase())) return text;
  const base = text.replace(/\s+\d+$/, '');
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n += 1;
  return `${base} ${n}`;
}

/**
 * The schedule `preset` makes for one half (`year`, `month` 0–11, `period` 1 or 2), worked out the
 * way Create Schedule would:
 *   name          the preset's name, numbered if the half already has it
 *   rows          its employees in the preset's order, each { employee, reason } — `reason` says why
 *                 one is left out (in another schedule this half, or no longer in its departments or
 *                 scheduled); null when they're on it
 *   signatoryIds  its signatories still in its departments (blank names always)
 *   fields        what Create Schedule saves (ScheduleBrowser's handleCreateSchedule): the departments,
 *                 the half, the name, the employees in order, the signatories, and every available
 *                 member as `candidateIds` (their old shift data for the half is cleared)
 * An employee of the preset no longer on record is simply not listed.
 */
export function presetSchedule({ preset, departments, employees, statuses, positions, schedules, year, month, period }) {
  const scope = coveredDepartmentIds(departments, preset);
  const members = employees.filter((e) => isStatusSchedulable(statuses, e.status) && inScheduleScope(e, scope));
  const memberIds = new Set(members.map((e) => e.id));
  const elsewhere = assignedElsewhereIds(schedules, year, month, period);
  const byId = new Map(employees.map((e) => [e.id, e]));

  const rows = preset.employeeIds
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((employee) => {
      if (!memberIds.has(employee.id)) return { employee, reason: 'no longer in its departments, or not scheduled' };
      const other = scheduleContaining(schedules, year, month, period, employee.id);
      return { employee, reason: other ? `already in "${other.name}" this half` : null };
    });
  const employeeIds = rows.filter((r) => !r.reason).map((r) => r.employee.id);
  const signatoryIds = (preset.signatoryIds ?? []).filter(
    (id) => blankSignatoryPosition(id) !== null || members.some((e) => e.id === id && isSignatoryEligible(positions, e))
  );
  const name = freeScheduleName(schedules, year, month, period, preset.name);

  return {
    name,
    rows,
    signatoryIds,
    fields: {
      ...departmentFields(departments, pickedDepartmentIds(preset)),
      year,
      month,
      period,
      name,
      employeeIds,
      signatoryIds,
      candidateIds: members.filter((e) => !elsewhere.has(e.id)).map((e) => e.id),
    },
  };
}
