import { useState } from 'react';
import { Button, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import { useMediaQuery } from '@mantine/hooks';
import ShiftBadge from '../ShiftCodeManager/ShiftBadge';
import { EmptyNote, PersonRow } from './HomeCard';
import { HOME_LIST_LIMIT } from './homeConfig';
import classes from './Home.module.css';

const TILES = [
  { key: 'am', label: 'AM shift' },
  { key: 'day', label: 'Day shift' },
  { key: 'pm', label: 'PM shift' },
  { key: 'night', label: 'Night shift' },
];

/**
 * "On duty today": how many employees are working today, how that splits into AM / Day / PM / Night
 * (byPeriod; "Other" only appears for a shift with no time of day, like a 24-hour duty), and who
 * they are. rows is { employee, code, shift }[] for just the working ones (see homeUtils.js's
 * splitDay) — already limited to the departments the signed-in user may see, so nothing here can
 * include anyone outside them. labelOf(employee) gives { name, position }.
 *
 * The card lists only the first 10 people, as a plain list with no department labels, so a busy day
 * doesn't swamp the page; "View all" opens a dialog with everyone working today, grouped by
 * department and searchable.
 */
export default function OnDutyPanel({ rows, byPeriod, dateLabel, departments, labelOf }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const fullScreen = useMediaQuery('(max-width: 48em)');

  const departmentName = (id) => departments.find((d) => d.id === id)?.name ?? 'No department';
  const order = (id) => {
    const index = departments.findIndex((d) => d.id === id);
    return index === -1 ? departments.length : index;
  };

  // Department order, then name — a stable order, so the first 10 are always the same people.
  const sorted = [...rows].sort(
    (a, b) => order(a.employee.departmentId) - order(b.employee.departmentId) || a.employee.name.localeCompare(b.employee.name)
  );
  const tiles = byPeriod.other > 0 ? [...TILES, { key: 'other', label: 'Other' }] : TILES;

  const needle = query.trim().toLowerCase();
  const matches = needle
    ? sorted.filter(({ employee }) =>
        [employee.name, employee.position, departmentName(employee.departmentId)].join(' ').toLowerCase().includes(needle)
      )
    : sorted;

  const renderRow = ({ employee, code, shift }) => {
    const { name, position } = labelOf(employee);
    return (
      <PersonRow
        key={employee.id}
        employee={employee}
        name={name}
        subtitle={position}
        right={<ShiftBadge code={code} background={shift.background} color={shift.color} title={shift.name} />}
      />
    );
  };

  // The dialog groups people under their department.
  const renderGroups = (list) => {
    const groups = new Map();
    for (const row of list) {
      const id = row.employee.departmentId;
      groups.set(id, [...(groups.get(id) ?? []), row]);
    }
    return [...groups.entries()].map(([id, groupRows]) => (
      <div key={id}>
        <div className={classes.groupHead}>
          <span>{departmentName(id)}</span>
          <span>{groupRows.length}</span>
        </div>
        {groupRows.map(renderRow)}
      </div>
    ));
  };

  return (
    <>
      <div className={classes.bigCount}>
        <span className={classes.bigNumber}>{rows.length}</span>
        <Text size="sm" c="dimmed">
          {rows.length === 1 ? 'employee working' : 'employees working'}
        </Text>
      </div>

      <div className={classes.tiles}>
        {tiles.map((tile) => (
          <div key={tile.key} className={classes.tile}>
            <span className={classes.tileNumber}>{byPeriod[tile.key]}</span>
            <span className={classes.tileLabel}>{tile.label}</span>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyNote>Nobody is on duty today. Shifts you save in Schedule show up here.</EmptyNote>
      ) : (
        <>
          <div className={classes.list}>{sorted.slice(0, HOME_LIST_LIMIT).map(renderRow)}</div>
          {rows.length > HOME_LIST_LIMIT && (
            <Button variant="light" size="compact-md" fullWidth onClick={() => setOpen(true)}>
              View all {rows.length} on duty
            </Button>
          )}
        </>
      )}

      <Modal
        opened={open}
        onClose={() => {
          setOpen(false);
          setQuery('');
        }}
        title={
          <div>
            <Text fw={700}>On duty today · {rows.length}</Text>
            <Text size="xs" c="dimmed">
              {dateLabel}
            </Text>
          </div>
        }
        size="lg"
        radius="lg"
        centered
        fullScreen={fullScreen}
        overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
      >
        <TextInput
          aria-label="Search people on duty"
          placeholder="Search name, position or department"
          variant="filled"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          mb="sm"
        />
        <div className={classes.dialogList}>
          {matches.length === 0 ? <EmptyNote>No one on duty matches that search.</EmptyNote> : renderGroups(matches)}
        </div>
      </Modal>
    </>
  );
}
