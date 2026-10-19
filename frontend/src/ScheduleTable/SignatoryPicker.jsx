import { ActionIcon, Input, Select, Stack, Text, Tooltip } from '@mantine/core';
import { usePrintSettings } from '../hooks/useSettings';
import { XIcon } from '../ShiftCodeManager/Icons';
import { isSignatoryEligible } from './scheduleUtils';
import { BLANK_SIGNATORY_PREFIX, activeStanding, blankSignatoryPosition, scheduleSignatorySlots, signatoryLabel } from './printUtilsProperties';
import classes from './SignatoryPicker.module.css';

/**
 * Who signs the printed schedule, one row per signature line in order, each with the label it takes
 * from Print Settings ("Prepared by:", "Reviewed by:"…). As many as Print Settings leaves for each
 * schedule: five lines in all, less its standing signatories (who sign every schedule and so aren't
 * offered here) and the approver. Each row is either
 *   - a person from the schedule's department (`members`, already scoped — a whole department
 *     includes its sub-departments' staff) whose position is ticked "can be a signatory"
 *     (Employee Management › Positions, hence `positions`), or
 *   - a blank name with just a position that can sign ("position:<name>", BLANK_SIGNATORY_PREFIX):
 *     it prints an empty name line over the position, and can be filled in later by picking a
 *     person in that row (its position's people listed first).
 * Used by Create Schedule (CreateScheduleForm.jsx), the preset editor (PresetsDialog.jsx) and a
 * schedule's details (ScheduleDetailsDialogs.jsx).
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

  // Only people whose position is marked "can be a signatory", and not a standing signatory; and,
  // for a blank name, only those positions.
  const eligible = members.filter((employee) => isSignatoryEligible(positions, employee) && !standingIds.has(employee.id));
  const signingPositions = positions.filter((p) => p.canSign).map((p) => p.name);
  const entries = value
    .filter((entry) => {
      const position = blankSignatoryPosition(entry);
      return position !== null ? signingPositions.includes(position) : eligible.some((e) => e.id === entry);
    })
    .slice(0, slots);
  const full = entries.length >= slots;

  // A row's choices: the people not already in another row (for a blank, its position's first),
  // then a blank name for each position that can sign.
  const optionsFor = (current) => {
    const taken = new Set(entries.filter((entry) => entry !== current && blankSignatoryPosition(entry) === null));
    const blankPosition = blankSignatoryPosition(current);
    const people = eligible
      .filter((employee) => !taken.has(employee.id))
      .sort((a, b) => Number(b.position === blankPosition) - Number(a.position === blankPosition))
      .map((employee) => ({ value: employee.id, label: employee.position ? `${employee.name} — ${employee.position}` : employee.name }));
    const blanks = signingPositions.map((position) => ({ value: BLANK_SIGNATORY_PREFIX + position, label: `Blank name — ${position}` }));
    return [
      { group: 'People', items: people },
      { group: 'Blank name (fill in later)', items: blanks },
    ].filter((group) => group.items.length > 0);
  };

  const replace = (index, entry) => onChange(entries.map((current, i) => (i === index ? entry : current)));
  const remove = (index) => onChange(entries.filter((_, i) => i !== index));

  const nothingToPick = eligible.length === 0 && signingPositions.length === 0;

  return (
    <Input.Wrapper
      // In the details dialog its heading already says it.
      label={hideLabel ? undefined : 'Signatories'}
      description={nothingToPick ? 'No one here can sign yet — tick "can be a signatory" on a position in Employee Management › Positions.' : undefined}
    >
      <Stack gap={6} mt={hideLabel ? 0 : 4}>
        {entries.map((entry, index) => (
          <div key={`${index}-${entry}`} className={classes.row}>
            <Text size="xs" c="dimmed" className={classes.label}>
              {signatoryLabel(settings, index)}
            </Text>
            <Select
              aria-label={`Signatory ${index + 1}`}
              variant="filled"
              size="sm"
              data={optionsFor(entry)}
              value={entry}
              onChange={(next) => next && replace(index, next)}
              searchable
              allowDeselect={false}
              nothingFoundMessage="Nobody found"
              className={classes.select}
              classNames={blankSignatoryPosition(entry) !== null ? { input: classes.blankInput } : undefined}
            />
            <Tooltip label="Remove" withArrow>
              <ActionIcon variant="subtle" color="gray" aria-label={`Remove signatory ${index + 1}`} onClick={() => remove(index)}>
                <XIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
          </div>
        ))}
        {!full && !nothingToPick && (
          <Select
            // A fresh field after each pick.
            key={entries.length}
            aria-label="Add a signatory"
            variant="filled"
            size="sm"
            placeholder={entries.length === 0 ? 'Choose who signs' : 'Add a signatory'}
            data={optionsFor(null)}
            value={null}
            onChange={(next) => next && onChange([...entries, next])}
            searchable
            nothingFoundMessage="Nobody found"
          />
        )}
      </Stack>
    </Input.Wrapper>
  );
}
