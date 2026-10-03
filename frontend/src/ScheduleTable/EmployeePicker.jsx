import { useState } from 'react';
import { Badge, Button, Checkbox, Group, Stack, Text, TextInput } from '@mantine/core';
import { SearchIcon } from '../ShiftCodeManager/Icons';
import { avatarColor, getInitials } from './scheduleUtils';
import classes from './CreateScheduleForm.module.css';

/**
 * A searchable checklist of employees with Select all / Deselect all, shared by Create Schedule
 * and the preset editor. `candidates` is `[{ employee, lockedLabel? }]` in display order — one
 * with a `lockedLabel` is shown disabled and unchecked with that text as a badge (e.g. already in
 * another schedule) and is never touched by Select all / Deselect all. `selectedIds` is a Set,
 * replaced wholesale through `onSelectedIdsChange`. Search narrows the list by name, position or
 * status, and Select all / Deselect all then act on just what's showing — so you can search
 * "Staff Nurse" and select only those. Give it a `key` that changes with whatever it's listing, so
 * the search resets along with it. `departmentId`/`departmentName` tag anyone from a different
 * (sub-)department than the one being listed.
 */
export default function EmployeePicker({ candidates, selectedIds, onSelectedIdsChange, departmentId, departmentName }) {
  const [search, setSearch] = useState('');

  const query = search.trim().toLowerCase();
  const visible = query
    ? candidates.filter(({ employee }) =>
        [employee.name, employee.position, employee.status].some((value) => (value ?? '').toLowerCase().includes(query))
      )
    : candidates;
  const visibleSelectableIds = visible.filter((c) => !c.lockedLabel).map((c) => c.employee.id);
  const allVisibleSelected = visibleSelectableIds.length > 0 && visibleSelectableIds.every((id) => selectedIds.has(id));
  const noneVisibleSelected = visibleSelectableIds.every((id) => !selectedIds.has(id));

  const selectAllVisible = () => onSelectedIdsChange(new Set([...selectedIds, ...visibleSelectableIds]));
  const deselectAllVisible = () => onSelectedIdsChange(new Set([...selectedIds].filter((id) => !visibleSelectableIds.includes(id))));
  const toggle = (employeeId) => {
    const next = new Set(selectedIds);
    if (next.has(employeeId)) next.delete(employeeId);
    else next.add(employeeId);
    onSelectedIdsChange(next);
  };

  return (
    <>
      <Group gap="xs" mt={4} wrap="wrap">
        <TextInput
          aria-label="Search employees"
          placeholder="Search name, position or status"
          variant="filled"
          leftSection={<SearchIcon />}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          style={{ flex: '1 1 200px' }}
        />
        <Button variant="light" size="sm" onClick={selectAllVisible} disabled={allVisibleSelected || visibleSelectableIds.length === 0}>
          Select all
        </Button>
        <Button variant="default" size="sm" onClick={deselectAllVisible} disabled={noneVisibleSelected}>
          Deselect all
        </Button>
      </Group>
      {visible.length === 0 && (
        <Text size="sm" c="dimmed" mt="xs">
          No employees match "{search.trim()}".
        </Text>
      )}
      <div className={classes.candidateScroll}>
        <Stack gap={4}>
          {visible.map(({ employee, lockedLabel }) => (
            <label key={employee.id} className={classes.candidateRow} data-disabled={lockedLabel ? true : undefined}>
              <Checkbox
                checked={!lockedLabel && selectedIds.has(employee.id)}
                disabled={Boolean(lockedLabel)}
                onChange={() => toggle(employee.id)}
                size="sm"
              />
              <div className={classes.candidateAvatar} style={{ '--avatar-color': `var(--mantine-color-${avatarColor(employee.name)}-6)` }}>
                {getInitials(employee.name)}
              </div>
              <div className={classes.candidateText}>
                <Text size="sm" fw={600} truncate>
                  {employee.name || 'Untitled'}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {employee.position || 'No position'} · {employee.status || 'No status'}
                  {employee.departmentId !== departmentId && ` · ${departmentName(employee.departmentId)}`}
                </Text>
              </div>
              {lockedLabel && (
                <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                  {lockedLabel}
                </Badge>
              )}
            </label>
          ))}
        </Stack>
      </div>
    </>
  );
}
