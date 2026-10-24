import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, ColorInput, Group, MultiSelect, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { departmentSelectData } from '../EmployeeManagement/employeeUtils';
import { SHIFT_PERIODS } from '../ScheduleTable/scheduleConfig';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import ShiftBadge from './ShiftBadge';
import TimeRangeFields from './TimeRangeFields';
import {
  BACKGROUND_SWATCHES,
  DEFAULT_SHIFT_VALUE,
  FONT_SWATCHES,
  cleanRanges,
  formatRange,
  hasErrors,
  newShiftDraft,
  shiftGroups,
  validateShift,
} from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';
import { STATUS_COLORS } from '../theme/status';

// The list opens inside the dialog, under its field — not floating over the page (Mantine's
// default), where on a phone it could flip up over the fields above and trail behind its field as
// the dialog scrolled.
const INLINE_DROPDOWN = { withinPortal: false, position: 'bottom', middlewares: { flip: false, shift: false } };

/** A Select for this form: its list opens below it, scrolls with the form, and is brought into view. */
function InlineSelect(props) {
  const ref = useRef(null);
  const reveal = () =>
    requestAnimationFrame(() => {
      const list = document.getElementById(ref.current?.getAttribute('aria-controls') ?? '');
      list?.closest('.mantine-Select-dropdown')?.scrollIntoView({ block: 'nearest' });
    });
  return <Select ref={ref} comboboxProps={INLINE_DROPDOWN} onDropdownOpen={reveal} {...props} />;
}

function Section({ title, description, children }) {
  return (
    <div>
      <Text size="sm" fw={600}>
        {title}
      </Text>
      {description && (
        <Text size="xs" c="dimmed">
          {description}
        </Text>
      )}
      <div className={classes.sectionBody}>{children}</div>
    </div>
  );
}

/**
 * Add / edit form. It keeps its own draft and only calls onSave with a
 * validated, cleaned shift, so cancelling never changes the real data.
 *
 * `readOnly` (no edit privilege) shows the shift's details without Save. Deleting is in the
 * dialog's header (see ShiftCodeManager), not this form.
 */
export default function ShiftCodeForm({ shift, groups, departments = [], existingShifts, readOnly = false, onSave, onCancel }) {
  const [draft, setDraft] = useState(() =>
    shift
      ? {
          ...shift,
          value: shift.value ?? DEFAULT_SHIFT_VALUE,
          departmentIds: shift.departmentIds ?? [],
          groups: shiftGroups(shift),
          ranges: shift.ranges.map((r) => ({ ...r, departmentIds: r.departmentIds ?? [] })),
        }
      : newShiftDraft()
  );
  const [errors, setErrors] = useState({ ranges: {} });
  // What the server rejected that isn't tied to one field (a network failure, say).
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  // "Assign to all departments": the main departments (sub-departments come with them).
  const mainDepartmentIds = departments.filter((d) => !d.parentId).map((d) => d.id);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateShift(draft, existingShifts);
    setErrors(found);
    setFormError('');
    if (hasErrors(found)) return;

    setSaving(true);
    try {
      // `onSave` resolves once saved (the parent then closes this form) or rejects with an ApiError.
      await onSave({
        ...draft,
        name: draft.name.trim(),
        code: draft.code.trim().toUpperCase(),
        ranges: cleanRanges(draft.ranges),
      });
    } catch (error) {
      setSaving(false);
      const fields = getFieldErrors(error);
      setErrors({ ranges: {}, ...fields });
      if (Object.keys(fields).length === 0) setFormError(getErrorMessage(error));
    }
  };

  const previewTimes = draft.ranges
    .filter((r) => r.start && r.end && r.start !== r.end)
    .map(formatRange)
    .join(' / ');

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="lg">
        {/* live preview of the chip exactly as it will look in the schedule */}
        <div className={classes.preview}>
          <ShiftBadge size="lg" code={draft.code || 'CODE'} background={draft.background} color={draft.color} />
          <div className={classes.previewText}>
            <Text fw={600} truncate>
              {draft.name || 'Untitled shift'}
            </Text>
            <Text size="sm" c="dimmed" truncate>
              {previewTimes || 'No fixed hours'}
            </Text>
          </div>
        </div>

        <fieldset disabled={readOnly} className={classes.fieldset}>
          <Section title="Details">
            <div className={classes.twoCols}>
              <TextInput
                label="Shift name"
                placeholder="e.g. Morning shift"
                variant="filled"
                data-autofocus
                value={draft.name}
                error={errors.name}
                onChange={(e) => set({ name: e.currentTarget.value })}
              />
              <TextInput
                label="Code"
                placeholder="e.g. AM"
                variant="filled"
                maxLength={8}
                value={draft.code}
                error={errors.code}
                onChange={(e) => set({ code: e.currentTarget.value.toUpperCase().replace(/\s/g, '') })}
              />
            </div>
          </Section>

          <Section
            title="Shift value"
            description="Workload weight for this shift — 0 for a shift with no work (day off, leave, etc.), 0.5 for a half day, up to 2 for a double."
          >
            <NumberInput
              aria-label="Shift value"
              variant="filled"
              min={0}
              step={0.5}
              decimalScale={1}
              fixedDecimalScale
              w={120}
              value={draft.value}
              onChange={(value) => set({ value: typeof value === 'number' ? value : 0 })}
            />
          </Section>

          <Section title="Colors" description="How the code looks in the schedule.">
            <div className={classes.twoCols}>
              <ColorInput
                label="Background"
                variant="filled"
                format="hex"
                swatches={BACKGROUND_SWATCHES}
                swatchesPerRow={7}
                value={draft.background}
                onChange={(background) => set({ background })}
              />
              <ColorInput
                label="Font color"
                variant="filled"
                format="hex"
                swatches={FONT_SWATCHES}
                swatchesPerRow={8}
                value={draft.color}
                onChange={(color) => set({ color })}
              />
            </div>
          </Section>

          <TimeRangeFields ranges={draft.ranges} errors={errors.ranges} departments={departments} onChange={(ranges) => set({ ranges })} />

          <Section
            title="Shift period"
            description="Time of day this shift represents — lets Home and the employee Shift summary tally AM/Day/PM/Night shifts for any code, not just ones literally named AM/PM/N."
          >
            <InlineSelect
              aria-label="Shift period"
              variant="filled"
              data={[{ value: 'none', label: 'None' }, ...SHIFT_PERIODS]}
              value={draft.period || 'none'}
              onChange={(value) => value !== null && set({ period: value === 'none' ? '' : value })}
              allowDeselect={false}
            />
          </Section>

          <Checkbox
            label="This is a holiday"
            description="Duty worked on a holiday, or the holiday itself taken off — lets an employee's workload tally holiday duty."
            checked={draft.isHoliday}
            onChange={(e) => set({ isHoliday: e.currentTarget.checked })}
          />

          <Checkbox
            label="Consumes a leave credit"
            description="Assigning this code to an employee automatically deducts one of their leave credits, logged with the date."
            checked={draft.consumesLeaveCredit}
            onChange={(e) => set({ consumesLeaveCredit: e.currentTarget.checked })}
          />

          <MultiSelect
            label="Departments"
            description="Everyone in these departments (and their sub-departments) can be given this code."
            placeholder={draft.departmentIds.length ? '' : 'None - only employees given it on their Shifts list'}
            variant="filled"
            data={departmentSelectData(departments)}
            value={draft.departmentIds}
            onChange={(ids) => set({ departmentIds: ids })}
            error={errors.departmentIds}
            searchable
            clearable
            hidePickedOptions
            nothingFoundMessage="No department matches"
            comboboxProps={{ withinPortal: true }}
          />
          {/* Every main department - each covers its sub-departments, so that's everyone. */}
          <Group justify="flex-end" mt={-8}>
            <Button
              variant="subtle"
              size="compact-xs"
              onClick={() => set({ departmentIds: mainDepartmentIds })}
              disabled={mainDepartmentIds.length === 0 || mainDepartmentIds.every((id) => draft.departmentIds.includes(id))}
            >
              Assign to all departments
            </Button>
          </Group>

          {groups.length > 0 && (
            <Section title="Schedule totals" description="The total columns in the schedule that count this code.">
              <MultiSelect
                aria-label="Counts toward"
                placeholder={draft.groups.length ? '' : 'Not counted'}
                variant="filled"
                data={groups}
                value={draft.groups}
                onChange={(value) => set({ groups: value })}
                error={errors.groups}
                clearable
                hidePickedOptions
                comboboxProps={{ withinPortal: true }}
              />
            </Section>
          )}

        </fieldset>

        {formError && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {formError}
          </Alert>
        )}

        <Group justify="flex-end" className={classes.formFooter}>
          <Button variant="default" onClick={onCancel}>
            {readOnly ? 'Close' : 'Cancel'}
          </Button>
          {!readOnly && (
            <Button type="submit" loading={saving}>
              {shift ? 'Save changes' : 'Add shift'}
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}
