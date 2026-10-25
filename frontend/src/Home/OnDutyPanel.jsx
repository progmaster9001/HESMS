import { useState } from 'react';
import { Button, SegmentedControl, Text, TextInput } from '@mantine/core';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import Modal from '../components/Modal';
import CountUp from '../motion/CountUp';
import { useMediaQuery } from '@mantine/hooks';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import { EmptyNote, PersonRow } from './HomeCard';
import { HOME_LIST_LIMIT } from './homeConfig';
import NotOnDutyDialog from './NotOnDutyDialog';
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

const OffIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M10 9v6M14 9v6" />
  </svg>
);

const CLOCK_LABELS = { in: 'Clocked in', out: 'Clocked out', none: 'Not clocked in' };

/** How a row moves: new ones drop in from above, and a reorder (someone just clocked in) slides. */
const SLIDE = { type: 'spring', stiffness: 380, damping: 34 };
const ROW_MOTION = {
  layout: 'position',
  initial: { opacity: 0, y: -10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: 0.12 } },
  transition: SLIDE,
};

/**
 * "On duty": who is on duty RIGHT NOW — within the time range of their assigned shift (their own
 * time for that code, from their employee form; a night shift from yesterday counts until it
 * ends) — with today's AM / Day / PM / Night split above. `nowRows` are those people (each with the
 * `range` that covers now), `rows` everyone with duty today; both come from homeUtils.js and are
 * already limited to the departments the signed-in user may see. labelOf(employee) gives
 * { name, position }.
 *
 * Each person shows their shift's time and - for roles allowed to see it (`clockOf`) - under it
 * "Clocked in" (green), "Clocked out" (red) or "Not clocked in" (grey), no times. Order: whoever
 * clocked in most recently first, then the rest by when their shift starts, then name; someone
 * clocking in slides to the top.
 *
 * The card lists the first 5 on duty now. "View all with duty today" opens the whole day's list,
 * searchable, in that order or grouped by department. "Not on duty" opens who is on leave or off
 * and who has no shift yet (NotOnDutyDialog).
 */
export default function OnDutyPanel({ rows, nowRows, now, byPeriod, dateLabel, departments, labelOf, clockOf, offRows, unassigned }) {
  const [open, setOpen] = useState(null); // null | 'day' | 'off'
  const [query, setQuery] = useState('');
  const [view, setView] = useState('order'); // the dialog: 'order' | 'department'
  const fullScreen = useMediaQuery('(max-width: 48em)');

  const departmentName = (id) => departments.find((d) => d.id === id)?.name ?? 'No department';
  const order = (id) => {
    const index = departments.findIndex((d) => d.id === id);
    return index === -1 ? departments.length : index;
  };
  // When they clocked in for this shift, as 'YYYY-MM-DDTHH:mm' (sorts as text), or '' if not yet.
  const clockedInAt = (row) => {
    const clockIn = clockOf?.(row)?.clockIn;
    return clockIn ? `${clockIn.date}T${clockIn.time}` : '';
  };
  // 'out' once they've clocked out for this shift, 'in' once they've clocked in, 'none' not yet -
  // or null when this role doesn't see clock-ins.
  const clockStateOf = (row) => {
    if (!clockOf) return null;
    const clock = clockOf(row);
    return clock?.clockOut ? 'out' : clock?.clockIn ? 'in' : 'none';
  };
  // When their shift starts ('HH:mm'): the range covering now, or their first.
  const startOf = (row) => (row.range ?? rangesOf(row, departments)[0])?.start ?? '99:99';
  // The latest clock-in first (nobody clocked in sorts after everyone who has), then the shift's
  // start, then name.
  const sort = (list) =>
    [...list].sort(
      (a, b) =>
        clockedInAt(b).localeCompare(clockedInAt(a)) || startOf(a).localeCompare(startOf(b)) || a.employee.name.localeCompare(b.employee.name)
    );
  const sortedNow = sort(nowRows);
  const sortedDay = sort(rows);
  const tiles = byPeriod.other > 0 ? [...TILES, { key: 'other', label: 'Other' }] : TILES;
  const timeNow = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const notOnDuty = offRows.length + unassigned.length;

  const needle = query.trim().toLowerCase();
  const matches = needle
    ? sortedDay.filter(({ employee }) =>
        [employee.name, employee.position, departmentName(employee.departmentId)].join(' ').toLowerCase().includes(needle)
      )
    : sortedDay;
  const close = () => {
    setOpen(null);
    setQuery('');
  };

  // A person: the time of their shift (the range covering now, or all of theirs), and under it
  // whether they've clocked in or out.
  const renderRow = (row) => {
    const { employee } = row;
    const { name, position } = labelOf(employee);
    const time = row.range ? formatRange(row.range) : rangesOf(row, departments).map(formatRange).join(' / ');
    const state = clockStateOf(row);
    return (
      <PersonRow
        employee={employee}
        name={name}
        subtitle={position}
        right={
          time || state ? (
            <span className={classes.dutyRight}>
              {time && <span className={classes.shiftTime}>{time}</span>}
              {state && (
                <span className={classes.clockState} data-state={state}>
                  {CLOCK_LABELS[state]}
                </span>
              )}
            </span>
          ) : null
        }
      />
    );
  };

  // A row in the dialog: the same person keeps their place in the animation (layoutId) when the
  // order changes or the view switches between one list and departments.
  const dialogRow = (row) => (
    <motion.div key={row.employee.id} layoutId={`with-duty-${row.employee.id}`} layout="position" transition={SLIDE}>
      {renderRow(row)}
    </motion.div>
  );

  // Grouped under their department, in department order; each group in the same order as above.
  const renderGroups = (list) => {
    const groups = new Map();
    for (const row of list) {
      const id = row.employee.departmentId;
      groups.set(id, [...(groups.get(id) ?? []), row]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => order(a) - order(b))
      .map(([id, groupRows]) => (
        <motion.div key={id} layout="position" transition={SLIDE}>
          <div className={classes.groupHead}>
            <span>{departmentName(id)}</span>
            <span>{groupRows.length}</span>
          </div>
          {groupRows.map(dialogRow)}
        </motion.div>
      ));
  };

  return (
    <>
      {/* The count of who is on duty now sits in the card's sky (SkyCard). */}
      <div className={classes.tiles}>
        {tiles.map((tile) => (
          <div key={tile.key} className={classes.tile}>
            <span className={classes.tileNumber}>
              <CountUp value={byPeriod[tile.key]} />
            </span>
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
            <div className={classes.list}>
              <AnimatePresence initial={false}>
                {sortedNow.slice(0, HOME_LIST_LIMIT).map((row) => (
                  <motion.div key={row.employee.id} {...ROW_MOTION}>
                    {renderRow(row)}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
          <Button variant="default" size="compact-md" fullWidth leftSection={<CalendarIcon />} onClick={() => setOpen('day')}>
            View all with duty today · {rows.length}
          </Button>
        </>
      )}
      <Button
        variant="default"
        size="compact-md"
        fullWidth
        leftSection={<OffIcon />}
        className={classes.offDutyButton}
        onClick={() => setOpen('off')}
      >
        Not on duty · {notOnDuty}
      </Button>

      <Modal
        opened={open === 'day'}
        onClose={close}
        title={
          <div>
            <Text fw={700}>With duty today · {rows.length}</Text>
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
        <div className={classes.dialogTools}>
          <TextInput
            aria-label="Search people with duty today"
            placeholder="Search name, position or department"
            variant="filled"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            className={classes.dialogSearch}
          />
          <SegmentedControl
            size="xs"
            value={view}
            onChange={setView}
            aria-label="How to list them"
            data={[
              { value: 'order', label: 'In order' },
              { value: 'department', label: 'By department' },
            ]}
          />
        </div>
        <motion.div className={classes.dialogList} layoutScroll>
          {matches.length === 0 ? (
            <EmptyNote>No one matches that search.</EmptyNote>
          ) : (
            <LayoutGroup id="with-duty-today">{view === 'department' ? renderGroups(matches) : matches.map(dialogRow)}</LayoutGroup>
          )}
        </motion.div>
      </Modal>

      <NotOnDutyDialog
        opened={open === 'off'}
        onClose={close}
        offRows={offRows}
        unassigned={unassigned}
        labelOf={labelOf}
        dateLabel={dateLabel}
      />
    </>
  );
}
