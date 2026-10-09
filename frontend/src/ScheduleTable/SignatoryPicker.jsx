import { MultiSelect, Text } from '@mantine/core';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePrintSettings } from '../hooks/useSettings';
import { isSignatoryEligible } from './scheduleUtils';
import { APPROVER_LABEL, activeStanding, scheduleSignatorySlots, signatoryLabel } from './printUtilsProperties';

/**
 * Who signs the printed schedule, picked from the schedule's department (`members` is already
 * scoped to it — a whole department includes its sub-departments' staff), in the order they're
 * picked, each taking the next label set in Print Settings ("Prepared by:", "Reviewed by:"…). As
 * many as Print Settings leaves for each schedule: five lines in all, less its standing
 * signatories (who sign every schedule and so aren't offered here) and the approver, both shown
 * as fixed lines. Only employees whose position is ticked "can be a signatory" (Employee
 * Management › Positions) are offered, so `positions` is needed too. Used by Create Schedule
 * (CreateScheduleForm.jsx), the preset editor (PresetsDialog.jsx) and a schedule's Signatories
 * dialog (ScheduleDetailsDialogs.jsx).
 *
 *   <SignatoryPicker members={employees} positions={positions} value={signatoryIds} onChange={setSignatoryIds} />
 */
export default function SignatoryPicker({ members, positions, value, onChange }) {
  const { settings } = usePrintSettings();
  const directory = useEmployeeDirectory();
  const slots = scheduleSignatorySlots(settings);
  const standing = activeStanding(settings);
  const standingIds = new Set(standing.filter((s) => !s.custom).map((s) => s.employeeId));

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
  const labels = Array.from({ length: slots }, (_, i) => signatoryLabel(settings, i).replace(/:$/, ''));
  const nameOf = (id) => directory.data.find((e) => e.id === id)?.name ?? 'someone no longer listed';

  return (
    <div>
      <MultiSelect
        label="Signatories"
        description={
          eligible.length === 0
            ? 'No one here can sign yet — tick "can be a signatory" on a position in Employee Management › Positions.'
            : `Up to ${slots} from this department, printed in the order you pick them (${labels.join(' / ')}).`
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
      <Text size="xs" c="dimmed" mt={6}>
        Then on every schedule (Print Settings):{' '}
        {standing.map((s, i) => (
          <span key={i}>
            {s.label} <b>{s.custom ? s.name : nameOf(s.employeeId)}</b>
            {' · '}
          </span>
        ))}
        {APPROVER_LABEL} <b>the approver</b>.
      </Text>
    </div>
  );
}
