import { ActionIcon, Button, Group, MultiSelect, Stack, Text, TextInput } from '@mantine/core';
import { departmentSelectData } from '../EmployeeManagement/employeeUtils';
import { PlusIcon, XIcon } from './Icons';
import { formatDuration, makeRange, rangeDuration } from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';

/**
 * Editable list of time ranges (a shift can have several, e.g. "6AM–2PM / 5AM–1PM"), each for
 * every department or for the ones picked (and their sub-departments). Uses the native time input,
 * so no extra Mantine package is needed.
 */
export default function TimeRangeFields({ ranges, errors, departments = [], onChange }) {
  const departmentData = departmentSelectData(departments);
  const update = (id, patch) => onChange(ranges.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id) => onChange(ranges.filter((r) => r.id !== id));
  const add = () => onChange([...ranges, makeRange()]);

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <div>
          <Text size="sm" fw={600}>
            Working hours
          </Text>
          <Text size="xs" c="dimmed">
            Optional. Leave empty for day off, leaves and similar codes.
          </Text>
        </div>
        <Button variant="light" size="compact-sm" leftSection={<PlusIcon width={14} height={14} />} onClick={add}>
          Add time range
        </Button>
      </Group>

      {ranges.map((range) => {
        const complete = range.start && range.end && range.start !== range.end;
        return (
          <Stack key={range.id} gap={4}>
            <div className={classes.rangeRow}>
              <TextInput
                type="time"
                variant="filled"
                aria-label="Start time"
                value={range.start}
                onChange={(e) => update(range.id, { start: e.currentTarget.value })}
              />
              <Text size="sm" c="dimmed">
                to
              </Text>
              <TextInput
                type="time"
                variant="filled"
                aria-label="End time"
                value={range.end}
                onChange={(e) => update(range.id, { end: e.currentTarget.value })}
              />
              <Text size="xs" c="dimmed" ta="right" className={classes.rangeDuration}>
                {complete ? formatDuration(rangeDuration(range)) : ''}
              </Text>
              <ActionIcon variant="subtle" color="gray" aria-label="Remove time range" onClick={() => remove(range.id)}>
                <XIcon />
              </ActionIcon>
            </div>
            <MultiSelect
              size="xs"
              variant="filled"
              aria-label="Departments for this time"
              placeholder={(range.departmentIds ?? []).length ? '' : 'All departments'}
              data={departmentData}
              value={range.departmentIds ?? []}
              onChange={(departmentIds) => update(range.id, { departmentIds })}
              searchable
              clearable
              hidePickedOptions
              nothingFoundMessage="No department matches"
              comboboxProps={{ withinPortal: true }}
            />
            {errors[range.id] && (
              <Text size="xs" c="red">
                {errors[range.id]}
              </Text>
            )}
          </Stack>
        );
      })}
    </Stack>
  );
}
