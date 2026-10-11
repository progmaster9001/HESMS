import { useState } from 'react';
import { Button, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import { useMediaQuery } from '@mantine/hooks';
import ShiftBadge from '../ShiftCodeManager/ShiftBadge';
import { formatRange, formatTime } from '../ShiftCodeManager/shiftCodeUtils';
import { EmptyNote, PersonRow } from './HomeCard';
import { HOME_LIST_LIMIT } from './homeConfig';
import { useSkyDialogProps } from './weather/skyContext';
import { rangesOf } from './homeUtils';
import classes from './Home.module.css';

const TILES = [
  { key: 'am', label: 'AM shift' },
  { key: 'day', label: 'Day shift' },
  { key: 'pm', label: 'PM shift' },
  { key: 'night', label: 'Night shift' },
];

const CalendarIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

/**
 * "On duty": who is on duty RIGHT NOW — within the time range of their assigned shift (their own
 * time for that code, from their employee form; a night shift from yesterday counts until it
 * ends) — with today's AM / Day / PM / Night split above. `nowRows` are those people (each with the
 * `range` that covers now), `rows` everyone with duty today; both come from homeUtils.js and are
 * already limited to the departments the signed-in user may see. labelOf(employee) gives
 * { name, position }.
 *
 * The card lists the first 5 on duty now; "View all … on duty now" opens them all, and the
 * outlined "Everyone with duty today" button below opens the whole day's list — both grouped by
 * department and searchable.
 */
export default function OnDutyPanel({ rows, nowRows, now, byPeriod, dateLabel, departments, labelOf, clockOf }) {
  const [open, setOpen] = useState(null); // null | 'now' | 'day'
  const [query, setQuery] = useState('');
  const fullScreen = useMediaQuery('(max-width: 48em)');
  // Opened from Duties today: the dialog wears its sky.
  const skyDialog = useSkyDialogProps();

  const departmentName = (id) => departments.find((d) => d.id === id)?.name ?? 'No department';
  const order = (id) => {
    const index = departments.findIndex((d) => d.id === id);
    return index === -1 ? departments.length : index;
  };
  // Department order, then name — a stable order, so the first 5 are always the same people.
  const sort = (list) =>
    [...list].sort(
      (a, b) => order(a.employee.departmentId) - order(b.employee.departmentId) || a.employee.name.localeCompare(b.employee.name)
    );
  const sortedNow = sort(nowRows);
  const sortedDay = sort(rows);
  const tiles = byPeriod.other > 0 ? [...TILES, { key: 'other', label: 'Other' }] : TILES;
  const timeNow = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  const dialogRows = open === 'now' ? sortedNow : sortedDay;
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? dialogRows.filter(({ employee }) =>
        [employee.name, employee.position, departmentName(employee.departmentId)].join(' ').toLowerCase().includes(needle)
      )
    : dialogRows;
  const close = () => {
    setOpen(null);
    setQuery('');
  };

  // A person: their shift code, and the time of it (the one covering now, or all of theirs) - and,
  // for roles allowed (clockOf), when they clocked in and out for that shift.
  const renderRow = (row) => {
    const { employee, code, shift } = row;
    const { name, position } = labelOf(employee);
    const time = row.range ? formatRange(row.range) : rangesOf(row).map(formatRange).join(' / ');
    const clock = clockOf ? clockOf(row) : null;
    const late = clock?.clockIn?.lateMinutes > 0 ? clock.clockIn.lateMinutes : 0;
    return (
      <PersonRow
        key={employee.id}
        employee={employee}
        name={name}
        subtitle={position}
        right={
          <span className={classes.dutyRight}>
            <span className={classes.shiftWithTime}>
              {time && <span className={classes.shiftTime}>{time}</span>}
              <ShiftBadge code={code} background={shift.background} color={shift.color} title={shift.name} />
            </span>
            {clock && (
              <span className={classes.clockTimes}>
                <span data-late={late > 0 || undefined} title={late > 0 ? `${late} min late` : undefined}>
                  In {clock.clockIn ? formatTime(clock.clockIn.time) : '—'}
                </span>
                {' · '}
                <span>Out {clock.clockOut ? formatTime(clock.clockOut.time) : '—'}</span>
              </span>
            )}
          </span>
        }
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
      {/* The count of who is on duty now sits in the card's sky (SkyCard). */}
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
          {nowRows.length === 0 ? (
            <EmptyNote>Nobody&apos;s shift covers this time ({timeNow}).</EmptyNote>
          ) : (
            <div className={classes.list}>{sortedNow.slice(0, HOME_LIST_LIMIT).map(renderRow)}</div>
          )}
          {nowRows.length > HOME_LIST_LIMIT && (
            <Button variant="light" size="compact-md" fullWidth onClick={() => setOpen('now')}>
              View all {nowRows.length} on duty now
            </Button>
          )}
          <Button variant="default" size="compact-md" fullWidth leftSection={<CalendarIcon />} onClick={() => setOpen('day')}>
            Everyone with duty today · {rows.length}
          </Button>
        </>
      )}

      <Modal
        {...skyDialog}
        opened={open !== null}
        onClose={close}
        title={
          <div>
            <Text fw={700}>
              {open === 'now' ? `On duty now · ${nowRows.length}` : `With duty today · ${rows.length}`}
            </Text>
            <Text size="xs" c="dimmed">
              {open === 'now' ? `${dateLabel}, ${timeNow}` : dateLabel}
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
          {matches.length === 0 ? <EmptyNote>No one matches that search.</EmptyNote> : renderGroups(matches)}
        </div>
      </Modal>
    </>
  );
}
