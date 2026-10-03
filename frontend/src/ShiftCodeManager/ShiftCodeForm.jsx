import { useState } from 'react';
import { Alert, Button, Checkbox, Chip, ColorInput, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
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
  validateShift,
} from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';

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
 * `onDelete` (an existing shift the user may delete) adds a Delete button, confirmed first; it
 * resolves once deleted (the parent then closes this form) or rejects with an ApiError, shown
 * here. `readOnly` (no edit privilege) shows the shift's details without Save.
 */
export default function ShiftCodeForm({ shift, departments, groups, existingShifts, readOnly = false, onSave, onDelete, onCancel }) {
  const mainDepartments = departments.filter((d) => !d.parentId);
  const [draft, setDraft] = useState(() =>
    shift
      ? {
          ...shift,
          value: shift.value ?? DEFAULT_SHIFT_VALUE,
          ranges: shift.ranges.map((r) => ({ ...r })),
          departments: [...shift.departments],
        }
      : newShiftDraft()
  );
  const [errors, setErrors] = useState({ ranges: {} });
  // What the server rejected that isn't tied to one field (a network failure, say).
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const handleDelete = async () => {
    setConfirmingDelete(false);
    setFormError('');
    setSaving(true);
    try {
      await onDelete();
    } catch (error) {
      setSaving(false);
      setFormError(getErrorMessage(error));
    }
  };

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

          <TimeRangeFields ranges={draft.ranges} errors={errors.ranges} onChange={(ranges) => set({ ranges })} />

          <Section
            title="Shift period"
            description="Time of day this shift represents — lets Home and the employee Shift summary tally AM/Day/PM/Night shifts for any code, not just ones literally named AM/PM/N."
          >
            <Select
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

          {groups.length > 0 && (
            <Section title="Schedule totals" description="Which total column in the schedule counts this code.">
              <Select
                aria-label="Counts toward"
                variant="filled"
                data={[{ value: 'none', label: 'Not counted' }, ...groups]}
                value={draft.group || 'none'}
                onChange={(value) => value !== null && set({ group: value === 'none' ? '' : value })}
                allowDeselect={false}
              />
            </Section>
          )}

          <div>
            <Group justify="space-between" align="flex-end">
              <div>
                <Text size="sm" fw={600}>
                  Departments
                </Text>
                <Text size="xs" c="dimmed">
                  Only these departments can pick this code — shared automatically with their sub-departments.
                </Text>
              </div>
              <Group gap="xs">
                <Button
                  variant="subtle"
                  size="compact-sm"
                  onClick={() => set({ departments: mainDepartments.map((d) => d.id) })}
                >
                  Select all
                </Button>
                <Button variant="subtle" color="gray" size="compact-sm" onClick={() => set({ departments: [] })}>
                  Clear
                </Button>
              </Group>
            </Group>
            <div className={classes.sectionBody}>
              <Chip.Group multiple value={draft.departments} onChange={(value) => set({ departments: value })}>
                <Group gap="xs">
                  {mainDepartments.map((department) => (
                    <Chip key={department.id} value={department.id} size="sm" variant="light">
                      {department.name}
                    </Chip>
                  ))}
                </Group>
              </Chip.Group>
            </div>
          </div>
        </fieldset>

        {formError && (
          <Alert color="red" variant="light" radius="md" role="alert">
            {formError}
          </Alert>
        )}

        <Group justify="space-between" className={classes.formFooter}>
          {onDelete ? (
            <Button variant="light" color="red" onClick={() => setConfirmingDelete(true)} disabled={saving}>
              Delete
            </Button>
          ) : (
            <span />
          )}
          <Group gap="sm">
            <Button variant="default" onClick={onCancel}>
              {readOnly ? 'Close' : 'Cancel'}
            </Button>
            {!readOnly && (
              <Button type="submit" loading={saving}>
                {shift ? 'Save changes' : 'Add shift'}
              </Button>
            )}
          </Group>
        </Group>
      </Stack>

      <ConfirmDeleteModal
        opened={confirmingDelete}
        title={`Delete ${shift?.name || 'this shift'}?`}
        description="It will be removed from every department. This can't be undone."
        confirmLabel="Delete shift"
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
      />
    </form>
  );
}
