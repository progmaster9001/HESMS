import { useState } from 'react';
import { Badge, Button, Checkbox, Group, Text, TextInput } from '@mantine/core';
import { SearchIcon } from '../ShiftCodeManager/Icons';
import classes from './CreateScheduleForm.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';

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
 *
 * `groupIds` (the departments being listed, in order — a main department then its sub-departments)
 * splits the list into one group per department, then "From other departments" for those set to be
 * scheduled here from elsewhere; each group's heading ticks or unticks all of it (of what's showing)
 * and says how many are ticked. With only one group there are no headings.
 */
export default function EmployeePicker({ candidates, selectedIds, onSelectedIdsChange, departmentId, departmentName, groupIds }) {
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
  // One group per department listed, then everyone from elsewhere; or one group, unheaded.
  const groupsOf = (list) =>
    groupIds
      ? [
          ...groupIds.map((id) => ({ key: id, label: departmentName(id), rows: list.filter((c) => c.employee.departmentId === id) })),
          { key: 'other', label: 'From other departments', rows: list.filter((c) => !groupIds.includes(c.employee.departmentId)) },
        ].filter((group) => group.rows.length > 0)
      : [{ key: 'all', rows: list }];
  // Headings when there's more than one group at all (not just among what the search shows).
  const headed = groupsOf(candidates).length > 1;
  const groups = groupsOf(visible);

  const toggleGroup = (ids, allTicked) =>
    onSelectedIdsChange(allTicked ? new Set([...selectedIds].filter((id) => !ids.includes(id))) : new Set([...selectedIds, ...ids]));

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
        {groups.map((group) => {
          const ids = group.rows.filter((c) => !c.lockedLabel).map((c) => c.employee.id);
          const ticked = ids.filter((id) => selectedIds.has(id)).length;
          const allTicked = ids.length > 0 && ticked === ids.length;
          return (
            <section key={group.key} className={classes.candidateGroup}>
              {headed && (
                <label className={classes.candidateGroupHead} data-disabled={ids.length === 0 || undefined}>
                  <Checkbox
                    size="xs"
                    checked={allTicked}
                    indeterminate={ticked > 0 && !allTicked}
                    disabled={ids.length === 0}
                    onChange={() => toggleGroup(ids, allTicked)}
                    aria-label={`Tick everyone in ${group.label}`}
                  />
                  <Text size="sm" fw={700} truncate>
                    {group.label}
                  </Text>
                  <Text size="xs" c="dimmed" ml="auto">
                    {ids.length > 0 ? `${ticked} of ${ids.length}` : 'None free'}
                  </Text>
                </label>
              )}
              <div className={classes.candidateGrid}>
                {group.rows.map(({ employee, lockedLabel }) => (
                  <label key={employee.id} className={classes.candidateRow} data-disabled={lockedLabel ? true : undefined}>
                    <Checkbox
                      checked={!lockedLabel && selectedIds.has(employee.id)}
                      disabled={Boolean(lockedLabel)}
                      onChange={() => toggle(employee.id)}
                      size="sm"
                    />
                    <EmployeeAvatar employee={employee} size={28} />
                    <div className={classes.candidateText}>
                      <Text size="sm" fw={600} truncate>
                        {employee.name || 'Untitled'}
                      </Text>
                      <Text size="xs" c="dimmed" truncate>
                        {employee.position || 'No position'} · {employee.status || 'No status'}
                        {/* Their department, when no heading already says it. */}
                        {employee.departmentId !== departmentId &&
                          (!headed || group.key === 'other') &&
                          ` · ${departmentName(employee.departmentId)}`}
                      </Text>
                    </div>
                    {lockedLabel && (
                      <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                        {lockedLabel}
                      </Badge>
                    )}
                  </label>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
