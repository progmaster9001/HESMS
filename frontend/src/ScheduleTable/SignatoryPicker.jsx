import { MultiSelect } from '@mantine/core';
import { usePrintSettings } from '../hooks/useSettings';
import { isSignatoryEligible } from './scheduleUtils';
import { activeStanding, scheduleSignatorySlots } from './printUtilsProperties';

/**
 * Who signs the printed schedule, picked from the schedule's department (`members` is already
 * scoped to it — a whole department includes its sub-departments' staff), in the order they're
 * picked, each taking the next label set in Print Settings ("Prepared by:", "Reviewed by:"…). As
 * many as Print Settings leaves for each schedule: five lines in all, less its standing
 * signatories (who sign every schedule and so aren't offered here) and the approver. Only
 * employees whose position is ticked "can be a signatory" (Employee Management › Positions) are
 * offered, so `positions` is needed too. Used by Create Schedule (CreateScheduleForm.jsx), the
 * preset editor (PresetsDialog.jsx) and a schedule's Signatories dialog (ScheduleDetailsDialogs.jsx).
 *
 *   <SignatoryPicker members={employees} positions={positions} value={signatoryIds} onChange={setSignatoryIds} [hideLabel] />
 */
export default function SignatoryPicker({ members, positions, value, onChange, hideLabel = false }) {
  const { settings } = usePrintSettings();
  const slots = scheduleSignatorySlots(settings);
  const standingIds = new Set(
    activeStanding(settings)
      .filter((s) => !s.custom)
      .map((s) => s.employeeId)
  );

  // Only people whose position is marked "can be a signatory", and not a standing signatory.
  const eligible = members.filter((employee) => isSignatoryEligible(positions, employee) && !standingIds.has(employee.id));
  const picked = value.filter((id) => eligible.some((e) => e.id === id)).slice(0, slots);
  const full = picked.length >= slots;
  const data = eligible.map((employee) => ({
    value: employee.id,
    label: employee.position ? `${employee.name} — ${employee.position}` : employee.name,
    // Once every line is taken, everyone else is greyed out until one is removed.
    disabled: full && !picked.includes(employee.id),
  }));

  return (
    <MultiSelect
      // In the Signatories dialog its title already says it.
      label={hideLabel ? undefined : 'Signatories'}
      aria-label="Signatories"
      // Only when nobody can be picked — the field would otherwise just look broken.
      description={
        eligible.length === 0
          ? 'No one here can sign yet — tick "can be a signatory" on a position in Employee Management › Positions.'
          : undefined
      }
      placeholder={picked.length === 0 ? 'Choose who signs' : undefined}
      variant="filled"
      data={data}
      value={picked}
      onChange={onChange}
      maxValues={slots}
      searchable
      clearable
      nothingFoundMessage="No one in this department can sign"
      hidePickedOptions
    />
  );
}
