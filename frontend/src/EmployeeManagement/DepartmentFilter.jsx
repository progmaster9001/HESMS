import { useState } from 'react';
import { Badge, Button, Checkbox, Combobox, InputBase, Text, useCombobox } from '@mantine/core';
import { BuildingIcon } from '../Layout/Icons';
import classes from './DepartmentFilter.module.css';

const ALL = '\u0000all';

/**
 * The Employees list's department filter: a one-line button — "All departments", the one picked,
 * or the first picked and "+2" — opening a checklist to search and tick. Sub-departments sit under
 * their main department; ticking a main department takes its sub-departments along (as the list's
 * filter does), so they show ticked with it. "All departments" or Clear empties the choice.
 *
 *   <DepartmentFilter departments={…in display order…} value={ids} onChange={(ids) => …} className={…} />
 */
export default function DepartmentFilter({ departments, value, onChange, className }) {
  const [search, setSearch] = useState('');
  const combobox = useCombobox({
    onDropdownClose: () => {
      combobox.resetSelectedOption();
      setSearch('');
    },
    onDropdownOpen: () => combobox.focusSearchInput(),
  });

  const byId = new Map(departments.map((d) => [d.id, d]));
  const picked = new Set(value);
  // A sub-department whose main department is picked: included with it.
  const coveredBy = (d) => (d.parentId && picked.has(d.parentId) ? byId.get(d.parentId) : null);

  const needle = search.trim().toLowerCase();
  const shown = needle ? departments.filter((d) => d.name.toLowerCase().includes(needle)) : departments;

  const toggle = (id) => {
    if (id === ALL) return onChange([]);
    if (picked.has(id)) return onChange(value.filter((v) => v !== id));
    // A main department covers its sub-departments: they needn't be picked as well.
    const subs = new Set(departments.filter((d) => d.parentId === id).map((d) => d.id));
    onChange([...value.filter((v) => !subs.has(v)), id]);
  };

  // What the button says.
  const names = value.map((id) => byId.get(id)?.name).filter(Boolean);
  const summary =
    names.length === 0 ? (
      <span className={classes.summaryText}>All departments</span>
    ) : (
      <>
        <span className={classes.summaryText}>{names[0]}</span>
        {names.length > 1 && (
          <Badge size="sm" variant="light" radius="sm" className={classes.more}>
            +{names.length - 1}
          </Badge>
        )}
      </>
    );

  return (
    <Combobox store={combobox} onOptionSubmit={toggle} position="bottom-start" width={280} shadow="md" withinPortal>
      <Combobox.Target>
        <InputBase
          component="button"
          type="button"
          pointer
          variant="filled"
          aria-label="Filter by department"
          title={names.length > 1 ? names.join(', ') : undefined}
          leftSection={<BuildingIcon width={15} height={15} />}
          rightSection={<Combobox.Chevron />}
          rightSectionPointerEvents="none"
          onClick={() => combobox.toggleDropdown()}
          className={className}
          classNames={{ input: classes.trigger }}
          data-active={names.length > 0 || undefined}
        >
          {summary}
        </InputBase>
      </Combobox.Target>

      <Combobox.Dropdown>
        <Combobox.Search value={search} onChange={(event) => setSearch(event.currentTarget.value)} placeholder="Search departments" />
        <Combobox.Options className={classes.options}>
          {!needle && (
            <Combobox.Option value={ALL} className={classes.option}>
              <Checkbox size="xs" checked={value.length === 0} readOnly tabIndex={-1} className={classes.check} />
              <span className={classes.allLabel}>All departments</span>
            </Combobox.Option>
          )}
          {shown.map((d) => {
            const parent = coveredBy(d);
            return (
              <Combobox.Option key={d.id} value={d.id} disabled={Boolean(parent)} className={classes.option} data-sub={d.parentId ? true : undefined}>
                <Checkbox size="xs" checked={picked.has(d.id) || Boolean(parent)} readOnly tabIndex={-1} className={classes.check} />
                <span className={classes.name}>{d.name}</span>
                {parent ? (
                  <Text span size="xs" c="dimmed" className={classes.hint}>
                    with {parent.name}
                  </Text>
                ) : (
                  needle &&
                  d.parentId && (
                    <Text span size="xs" c="dimmed" className={classes.hint}>
                      {byId.get(d.parentId)?.name}
                    </Text>
                  )
                )}
              </Combobox.Option>
            );
          })}
          {shown.length === 0 && <Combobox.Empty>No department matches</Combobox.Empty>}
        </Combobox.Options>
        {value.length > 0 && (
          <Combobox.Footer className={classes.footer}>
            <Text size="xs" c="dimmed">
              {value.length} selected
            </Text>
            <Button variant="subtle" size="compact-xs" onClick={() => onChange([])}>
              Clear
            </Button>
          </Combobox.Footer>
        )}
      </Combobox.Dropdown>
    </Combobox>
  );
}
