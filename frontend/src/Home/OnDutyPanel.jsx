import { useState } from 'react';
import { Button, Text, TextInput } from '@mantine/core';
import { AnimatePresence, motion } from 'framer-motion';
import Modal from '../components/Modal';
import { useMediaQuery } from '@mantine/hooks';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import { EmptyNote, PersonRow } from './HomeCard';
import { HOME_LIST_LIMIT } from './homeConfig';
import NotOnDutyDialog from './NotOnDutyDialog';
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

const OffIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M10 9v6M14 9v6" />
  </svg>
);

/** How a row moves: new ones drop in from above, and a reorder (someone just clocked in) slides. */
const ROW_MOTION = {
  layout: 'position',
  initial: { opacity: 0, y: -10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: 0.12 } },
  transition: { type: 'spring', stiffness: 380, damping: 34 },
};

/**
 * "On duty": who is on duty RIGHT NOW — within the time range of their assigned shift (their own
 * time for that code, from their employee form; a night shift from yesterday counts until it
 * ends) — with today's AM / Day / PM / Night split above. `nowRows` are those people (each with the
 * `range` that covers now), `rows` everyone with duty today; both come from homeUtils.js and are
 * already limited to the departments the signed-in user may see. labelOf(employee) gives
 * { name, position }.
 *
 * Each person shows their shift's time and - for roles allowed to see it (`clockOf`) - a dot on
 * their avatar for whether they've clocked in for it (late in orange); then the latest clock-in is
 * first, and someone clocking in slides to the top. Without it, department order, then name.
 *
 * The card lists the first 5 on duty now; "View all … on duty now" opens them all, and
 * "Everyone with duty today" the whole day's list — both grouped by department and searchable.
 * "Not on duty" opens who is on leave or off and who has no shift yet (NotOnDutyDialog).
 */
export default function OnDutyPanel({ rows, nowRows, now, byPeriod, dateLabel, departments, labelOf, clockOf, offRows, unassigned }) {
  const [open, setOpen] = useState(null); // null | 'now' | 'day' | 'off'
  const [query, setQuery] = useState('');
  const fullScreen = useMediaQuery('(max-width: 48em)');
  // Opened from Duties today: the dialog wears its sky.
  const skyDialog = useSkyDialogProps();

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
  const presenceOf = (row) => {
    if (!clockOf) return undefined;
    const clockIn = clockOf(row)?.clockIn;
    if (!clockIn) return 'out';
    return clockIn.lateMinutes > 0 ? 'late' : 'in';
  };
  // The latest clock-in first (when shown), then department order, then name.
  const sort = (list) =>
    [...list].sort(
      (a, b) =>
        clockedInAt(b).localeCompare(clockedInAt(a)) ||
        order(a.employee.departmentId) - order(b.employee.departmentId) ||
        a.employee.name.localeCompare(b.employee.name)
    );
  const sortedNow = sort(nowRows);
  const sortedDay = sort(rows);
  const tiles = byPeriod.other > 0 ? [...TILES, { key: 'other', label: 'Other' }] : TILES;
  const timeNow = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const notOnDuty = offRows.length + unassigned.length;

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

  // A person: the time of their shift (the range covering now, or all of theirs), and the dot.
  const renderRow = (row) => {
    const { employee } = row;
    const { name, position } = labelOf(employee);
    const time = row.range ? formatRange(row.range) : rangesOf(row).map(formatRange).join(' / ');
    return (
      <PersonRow
        employee={employee}
        name={name}
        subtitle={position}
        presence={presenceOf(row)}
        right={time ? <span className={classes.shiftTime}>{time}</span> : null}
      />
    );
  };

  // The dialog groups people under their department, in department order.
  const renderGroups = (list) => {
    const groups = new Map();
    for (const row of list) {
      const id = row.employee.departmentId;
      groups.set(id, [...(groups.get(id) ?? []), row]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => order(a) - order(b))
      .map(([id, groupRows]) => (
        <div key={id}>
          <div className={classes.groupHead}>
            <span>{departmentName(id)}</span>
            <span>{groupRows.length}</span>
          </div>
          {groupRows.map((row) => (
            <div key={row.employee.id}>{renderRow(row)}</div>
          ))}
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
          {clockOf && nowRows.length > 0 && (
            <div className={classes.presenceKey} aria-hidden>
              <span>
                <i data-state="in" /> Clocked in
              </span>
              <span>
                <i data-state="late" /> Late
              </span>
              <span>
                <i /> Not yet
              </span>
            </div>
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
        {...skyDialog}
        opened={open === 'now' || open === 'day'}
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
