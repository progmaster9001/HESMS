import { MultiSelect, Text } from '@mantine/core';
import { isSignatoryEligible } from './scheduleUtils';
import { MAX_EMPLOYEE_SIGNATORIES, MEDICAL_DIRECTOR, MEDICAL_DIRECTOR_LABEL, SIGNATORY_LABELS } from './printUtilsProperties';

/**
 * Who signs the printed schedule, picked from the schedule's department: at most two employees
 * (`members` is already scoped to the chosen department — a whole department includes its
 * sub-departments' staff), in the order they're picked — the first prints as "Prepared by", the
 * second as "Reviewed by". Only employees whose position is ticked "can be a signatory" in the
 * Positions dialog are offered, so `positions` is needed too. The Medical Director always signs third and isn't a choice, so it's
 * shown here as a fixed line rather than an option. Used by Create Schedule (CreateScheduleForm.jsx)
 * and the preset editor (PresetsDialog.jsx).
 *
 *   <SignatoryPicker members={employees} positions={positions} value={signatoryIds} onChange={setSignatoryIds} />
 */
export default function SignatoryPicker({ members, positions, value, onChange }) {
  // Only people whose position is marked "can be a signatory" (Employee Management > Positions).
  const eligible = members.filter((employee) => isSignatoryEligible(positions, employee));
  const picked = value.filter((id) => eligible.some((e) => e.id === id));
  const full = picked.length >= MAX_EMPLOYEE_SIGNATORIES;
  const data = eligible.map((employee) => ({
    value: employee.id,
    label: employee.position ? `${employee.name} — ${employee.position}` : employee.name,
    // Once two are picked, everyone else is greyed out until one is removed.
    disabled: full && !picked.includes(employee.id),
  }));

  return (
    <div>
      <MultiSelect
        label="Signatories"
        description={
          eligible.length === 0
            ? 'No one here can sign yet — tick "can be a signatory" on a position in Employee Management › Positions.'
            : `Up to ${MAX_EMPLOYEE_SIGNATORIES} from this department, printed in the order you pick them (${SIGNATORY_LABELS.join(' / ')}).`
        }
        placeholder={picked.length === 0 ? 'Choose who signs' : undefined}
        variant="filled"
        data={data}
        value={picked}
        onChange={onChange}
        maxValues={MAX_EMPLOYEE_SIGNATORIES}
        searchable
        clearable
        nothingFoundMessage="No one in this department can sign"
        hidePickedOptions
      />
      <Text size="xs" c="dimmed" mt={6}>
        {MEDICAL_DIRECTOR_LABEL} <b>{MEDICAL_DIRECTOR.title}</b> — always included, can&apos;t be changed.
      </Text>
    </div>
  );
}
