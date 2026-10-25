import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ActionIcon, Badge, Button, Group, SegmentedControl, Table, Text, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import PageHeader from '../components/PageHeader';
import { AnimatePresence, motion } from 'framer-motion';
import { slideVariants } from '../motion/motion';
import useListMotion from '../motion/useListMotion';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { deletePreset, savePreset, usePresets } from '../hooks/usePresets';
import { createSchedule, useSchedules, useShifts } from '../hooks/useSchedules';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { useStatuses } from '../hooks/useStatuses';
import CreateScheduleForm from './CreateScheduleForm';
import PresetPicker from './PresetPicker';
import { ADMIN_ROLE } from '../constants/roles';
import { useDepartmentScope, usePermissions, usePermissionsState } from '../Layout/PermissionsContext';
import { visibleDepartments } from '../Layout/permissions';
import PresetsDialog from './PresetsDialog';
import SchedulePrintView from './SchedulePrintView';
import ScheduleBrowserNav from './ScheduleBrowserNav';
import { pickedDepartmentIds } from './scheduleUtils';
import useScheduleBrowser from './useScheduleBrowser';
import classes from './ScheduleBrowser.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

// motion.create(...) once per file (module scope), not per render — it wraps Mantine's own
// Table.Tbody/Table.Tr so their internal useTableContext()-driven classes/attributes stay
// intact, while giving Framer Motion the DOM ref it needs to animate.
const MotionTbody = motion.create(Table.Tbody);
const MotionTr = motion.create(Table.Tr);

const ViewIcon = (props) => (
  <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
       strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const OpenIcon = (props) => (
  <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
       strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);

// The totals each row shows, in two groups under the table's top header row; `title` is the full
// name (the schedule table's own footer wording), shown on hover. `tone` marks the shift columns.
const SHIFT_COLUMNS = [
  { key: 'day', label: 'Day', title: 'Total Day Shift', tone: 'day' },
  { key: 'am', label: 'AM', title: 'Total AM Shift', tone: 'am' },
  { key: 'pm', label: 'PM', title: 'Total PM Shift', tone: 'pm' },
  { key: 'night', label: 'Night', title: 'Total Night Shift', tone: 'night' },
];
const DAY_COLUMNS = [
  { key: 'present', label: 'Present', title: 'Physically present' },
  { key: 'phyOff', label: 'Off', title: 'Physically off' },
  { key: 'incentive', label: 'Incentive', title: 'Incentive leave' },
  { key: 'unpaid', label: 'Unpaid', title: 'Unpaid leave' },
  { key: 'onCall', label: 'On call', title: 'On call duty' },
];
const METRIC_COLUMNS = [...SHIFT_COLUMNS, ...DAY_COLUMNS];

/** A total in the table: zeros faded, so the numbers that matter stand out. */
const Count = ({ value }) => (
  <span className={classes.count} data-zero={!value || undefined}>
    {value ?? 0}
  </span>
);

/**
 * Landing page for Shift Management > Schedule: pick a year/month from the side panel, see
 * which schedules already have shifts assigned that month, and jump into one's table
 * (`/schedule/table?schedule=<id>`) or create a new one via a dialog.
 *
 * A department/period can have more than one schedule at once (e.g. Nursing's 1–15 period could
 * have both a "Day Crew" and a "Night Crew", each with its own roster) — every schedule gets its
 * own row here and its own id, rather than departments being the unit shown. A schedule gets a
 * row as soon as it's created, even before any shifts are assigned (its totals are derived live
 * from `shifts`, the same flat map the table itself edits). Each row summarizes that schedule the
 * same way its own table's footer does.
 *
 * Creating a schedule here (see createSchedule below) is one API call (POST /schedules): it records
 * the department, year, month, period, name and exactly who's in it, the server assigns its id,
 * and clears out whatever shift data already existed for every candidate the dialog considered,
 * so a newly "created" schedule genuinely starts blank. It then opens that schedule's
 * (still-empty) table.
 *
 * Each row's view button opens the same table a row click does — it's just an explicit,
 * always-visible way to get there.
 *
 * Everything shown comes from the data layer (src/hooks/):
 *   <ScheduleBrowser />
 */
export default function ScheduleBrowser() {
  const departments = useDepartments();
  const employees = useEmployeeDirectory();
  const positions = usePositions();
  const statuses = useStatuses();
  const shiftCodes = useShiftCodes();
  const shifts = useShifts();
  const schedules = useSchedules();
  const presets = usePresets();

  return (
    <DataState
      state={combineResources(departments, employees, positions, statuses, shiftCodes, shifts, schedules, presets)}
      loadingLabel="Loading schedules…"
      errorTitle="Unable to load schedules."
      card
    >
      {() => (
        <ScheduleBrowserView
          departments={departments.data}
          employees={employees.data}
          positions={positions.data}
          statuses={statuses.data}
          shiftCodes={shiftCodes.data}
          shifts={shifts.data}
          schedules={schedules.data}
          presets={presets.data}
        />
      )}
    </DataState>
  );
}

function ScheduleBrowserView({ departments, employees, positions, statuses, shiftCodes, shifts, schedules, presets }) {
  const navigate = useNavigate();
  // Schedule privileges (Users > Access matrix): Create Schedule needs Add, managing Presets needs Edit.
  const can = usePermissions('schedule');
  // A user limited to certain departments (Users page) only sees those departments' schedules and
  // presets, and can only create new ones for them. Exclusivity checks (who's already in another
  // schedule) still look at every schedule, so Create Schedule gets the full list.
  const scope = useDepartmentScope();
  const scopedDepartments = useMemo(() => visibleDepartments(departments, scope.ids), [departments, scope.ids]);
  // Its department, or every one of the sub-departments it's for.
  const inScope = (record) => pickedDepartmentIds(record).every(scope.allows);
  const scopedSchedules = useMemo(
    () => (scope.limited ? Object.fromEntries(Object.entries(schedules).filter(([, s]) => inScope(s))) : schedules),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schedules, scope.ids]
  );
  const scopedPresets = useMemo(
    () => (scope.limited ? Object.fromEntries(Object.entries(presets).filter(([, p]) => inScope(p))) : presets),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presets, scope.ids]
  );
  const browser = useScheduleBrowser({ departments, employees, shifts, shiftCodes, schedules: scopedSchedules });
  // Create Schedule's two steps: 'pick' (a preset, PresetPicker.jsx) then, for one from scratch, 'new'
  // (CreateScheduleForm.jsx); false while closed.
  const [creating, setCreating] = useState(false);
  // The half Create Schedule is for: the one browsed, or whichever was picked on the presets step.
  const [createPeriod, setCreatePeriod] = useState(1);
  const listMotion = useListMotion();
  // Where the page is (year, month, half) as one number, and which way the last move went (1 later,
  // -1 earlier): the month's title and its list slide in from that side.
  const position = (browser.year * 12 + browser.month) * 2 + (browser.half - 1);
  const [lastPosition, setLastPosition] = useState(position);
  const [direction, setDirection] = useState(0);
  if (position !== lastPosition) {
    setLastPosition(position);
    setDirection(position > lastPosition ? 1 : -1);
  }
  const [viewingPrint, setViewingPrint] = useState(null); // a schedule id: its printed version is open
  // A past month is locked (see useSchedule): only an Admin can create a schedule there. The API
  // enforces it.
  const isAdmin = usePermissionsState().role === ADMIN_ROLE;
  const now = new Date();
  const viewingPastMonth = browser.year * 12 + browser.month < now.getFullYear() * 12 + now.getMonth();
  const canCreate = can.add && (!viewingPastMonth || isAdmin);
  const [managingPresets, setManagingPresets] = useState(false);
  // The presets this user may start from: their departments' (scopedPresets), whose department still exists.
  const usablePresets = Object.values(scopedPresets).filter((p) => scopedDepartments.some((d) => d.id === p.departmentId));
  // Opens on the presets ("Create new schedule" there goes on to the full form) — or, with none to
  // pick from, straight on the form.
  const openCreate = () => {
    setCreatePeriod(browser.half);
    setCreating(usablePresets.length > 0 ? 'pick' : 'new');
  };

  // The half's schedules under their main departments (a sub-department's, e.g. ICU, under
  // Nursing — the departments people think in), in the Departments page's order; within one, its
  // own schedules first, then its sub-departments' in their order, then by name.
  const groupByDepartment = (rows) => {
    const at = (id) => {
      const index = departments.findIndex((d) => d.id === id);
      return index < 0 ? Number.MAX_SAFE_INTEGER : index;
    };
    const mainOf = (department) => (department?.parentId ? departments.find((d) => d.id === department.parentId) : department);
    const placed = rows.map((row) => {
      const main = mainOf(row.department);
      return { row, main, mainAt: at(main?.id), ownAt: row.department?.parentId ? at(row.department.id) : -1 };
    });
    placed.sort(
      (a, b) =>
        a.mainAt - b.mainAt ||
        a.ownAt - b.ownAt ||
        (a.row.schedule.name ?? '').localeCompare(b.row.schedule.name ?? '', undefined, { numeric: true })
    );
    const groups = [];
    for (const { row, main } of placed) {
      const last = groups.at(-1);
      if (last && last.main === main) last.rows.push(row);
      else groups.push({ main, key: main?.id ?? 'none', name: main?.name ?? 'No department', rows: [row] });
    }
    return groups;
  };
  // Whether a row has no shifts yet (every total zero).
  const isEmpty = (row) => METRIC_COLUMNS.every((col) => !row[col.key]) && !row.workDays;
  // Its label beside the people: "No shifts yet", or "Incomplete" while some days are still blank.
  const fillBadge = (row, props) => {
    if (isEmpty(row) || row.blankDays === row.employeeCount * row.dayCount) {
      return (
        <Badge size="xs" variant="light" color={STATUS_COLORS.warning} radius="sm" tt="none" {...props}>
          No shifts yet
        </Badge>
      );
    }
    if (!row.blankDays) return null;
    const detail = `${row.blankDays} ${row.blankDays === 1 ? 'day' : 'days'} with no shift, across ${row.peopleWithBlanks} ${
      row.peopleWithBlanks === 1 ? 'person' : 'people'
    }`;
    return (
      <Tooltip label={detail} withArrow openDelay={200}>
        <Badge size="xs" variant="light" color={STATUS_COLORS.warning} radius="sm" tt="none" {...props}>
          Incomplete · {row.blankDays} blank
        </Badge>
      </Tooltip>
    );
  };
  // "by Juan Dela Cruz" — whoever made it, when that's known.
  const creator = (row) => row.schedule.createdBy?.name;

  // Opening a schedule (its table, where shifts are filled in) takes the Schedule Edit privilege;
  // anyone who can see the list can still look at its printed version (the eye button).
  const canOpen = can.edit;
  const goToTable = (scheduleId) => navigate(`/schedule/table?schedule=${scheduleId}`);

  // What Create Schedule actually persists (see CreateScheduleForm): a new schedule record — plus
  // clearing any pre-existing shift data for every candidate the dialog considered
  // (`resetShiftsFor`), so this schedule genuinely starts fresh rather than reusing whatever was
  // there before. The form already excludes anyone in another schedule for this period, and the
  // API rejects a double-booking anyway. Rejections propagate to the form, which shows them.
  const handleCreateSchedule = async ({ candidateIds, ...schedule }) => {
    const department = departments.find((d) => d.id === schedule.departmentId);
    const created = await createSchedule({
      ...schedule,
      name: schedule.name || department?.name || 'Schedule',
      resetShiftsFor: candidateIds,
    });
    setCreating(false);
    notify.success(`${created.name} created`);
    if (canOpen) goToTable(created.id);
  };

  return (
    <div className={classes.layout}>
      <ScheduleBrowserNav
        year={browser.year}
        month={browser.month}
        yearOptions={browser.yearOptions}
        onYearChange={browser.setYear}
        onMonthChange={browser.setMonth}
      />

      <div className={classes.content}>
        <PageHeader
          className={classes.pageHeader}
          title={
            <span className={classes.monthTitle}>
              <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                <motion.span key={browser.monthLabel} custom={direction} variants={slideVariants} initial="enter" animate="center" exit="exit">
                  {browser.monthLabel}
                </motion.span>
              </AnimatePresence>
            </span>
          }
          plain
          actions={
            <>
              {can.edit && (
                <Button variant="default" onClick={() => setManagingPresets(true)}>
                  Preset
                </Button>
              )}
              {canCreate && (
                <Button onClick={openCreate}>
                  {/* One span, so the space before "Schedule" isn't dropped by the button's flex layout. */}
                  <span>
                    + Create<span className={classes.longLabel}>&nbsp;Schedule</span>
                  </span>
                </Button>
              )}
            </>
          }
        />

        {browser.periods.filter(({ period }) => period === browser.half).map(({ rows }) => (
          <section key="half" className={classes.periodCard}>
            {/* One half at a time: the switch at the top of the list shows each half's days and how
                many schedules it has. */}
            <div className={classes.periodHead}>
              <SegmentedControl
                radius="md"
                aria-label="Half"
                value={String(browser.half)}
                onChange={(value) => browser.setHalf(Number(value))}
                data={browser.periods.map((half) => ({
                  value: String(half.period),
                  label: (
                    <span className={classes.halfOption}>
                      <span className={classes.halfName}>{half.period === 1 ? '1st' : '2nd'} Half</span>
                      <span className={classes.halfMeta}>
                        {half.label}
                        <span className={classes.halfCount}>
                          {' '}
                          · {half.rows.length} {half.rows.length === 1 ? 'schedule' : 'schedules'}
                        </span>
                      </span>
                    </span>
                  ),
                }))}
              />
            </div>

            {/* A new month or half slides in from the side it's on (its rows staggering in again), the
                old one sliding out the other way. Its own AnimatePresence: the page's (the route
                transition) would hold back the first animation of anything mounted inside it. */}
            <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={position}
              className={classes.periodBody}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
            {rows.length === 0 ? (
              <Text size="sm" c="dimmed" className={classes.periodEmpty}>
                No schedules yet for this half.
              </Text>
            ) : (
              <>
                {/* Wider screens: the table. Phones get the cards below instead (CSS picks one). */}
                <div className={classes.tableScroll}>
                  <Table className={classes.table} withRowBorders={false}>
                    <Table.Thead>
                      <Table.Tr className={classes.groupRow}>
                        <Table.Th rowSpan={2} className={classes.nameHead}>
                          Schedule
                        </Table.Th>
                        <Table.Th colSpan={SHIFT_COLUMNS.length} className={classes.groupHead}>
                          Shifts
                        </Table.Th>
                        <Table.Th colSpan={DAY_COLUMNS.length} className={classes.groupHead}>
                          Days
                        </Table.Th>
                        <Table.Th rowSpan={2} className={classes.totalHead} title="Total working days">
                          Working days
                        </Table.Th>
                        <Table.Th rowSpan={2} className={classes.actionsHead} aria-label="Actions" />
                      </Table.Tr>
                      <Table.Tr>
                        {METRIC_COLUMNS.map((col) => (
                          <Table.Th key={col.key} title={col.title} data-group-start={col.key === DAY_COLUMNS[0].key || undefined}>
                            {col.tone && <span className={classes.toneDot} data-tone={col.tone} />}
                            {col.label}
                          </Table.Th>
                        ))}
                      </Table.Tr>
                    </Table.Thead>
                    <MotionTbody variants={listMotion.container} initial="hidden" animate="visible">
                      {groupByDepartment(rows).flatMap((group) => [
                        // Each department starts with its name across the table.
                        <MotionTr key={`dept-${group.key}`} variants={listMotion.item} className={classes.deptRow}>
                          <Table.Td colSpan={METRIC_COLUMNS.length + 3}>
                            <span className={classes.deptLabel}>
                              {group.name}
                              <span className={classes.deptCount}> · {group.rows.length}</span>
                            </span>
                          </Table.Td>
                        </MotionTr>,
                        ...group.rows.map((row) => {
                        return (
                          <MotionTr
                            key={row.schedule.id}
                            variants={listMotion.item}
                            className={classes.row}
                            data-openable={canOpen || undefined}
                            onClick={canOpen ? () => goToTable(row.schedule.id) : undefined}
                          >
                            <Table.Td className={classes.nameCell}>
                              <div className={classes.scheduleName}>
                                <span className={classes.nameText}>
                                  <span className={classes.nameLine}>{row.schedule.name}</span>
                                  <span className={classes.subLine}>
                                    {row.employeeCount} {row.employeeCount === 1 ? 'person' : 'people'}
                                    {creator(row) && ` · by ${creator(row)}`}
                                    {fillBadge(row, { ml: 6 })}
                                  </span>
                                </span>
                              </div>
                            </Table.Td>
                            {METRIC_COLUMNS.map((col) => (
                              <Table.Td key={col.key} data-group-start={col.key === DAY_COLUMNS[0].key || undefined}>
                                <Count value={row[col.key]} />
                              </Table.Td>
                            ))}
                            <Table.Td className={classes.totalCell}>
                              <Count value={row.workDays} />
                            </Table.Td>
                            <Table.Td className={classes.actionsCell}>
                              <Group gap={2} wrap="nowrap" justify="flex-end">
                                {/* The printed version, to look at: open to anyone who sees the list, past months too. */}
                                <Tooltip label="View printed version" position="left" withArrow openDelay={300}>
                                  <ActionIcon
                                    variant="subtle"
                                    color="gray"
                                    aria-label="View printed version"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setViewingPrint(row.schedule.id);
                                    }}
                                  >
                                    <ViewIcon />
                                  </ActionIcon>
                                </Tooltip>
                                {canOpen && <OpenIcon className={classes.openIcon} />}
                              </Group>
                            </Table.Td>
                          </MotionTr>
                        );
                        }),
                      ])}
                    </MotionTbody>
                  </Table>
                </div>

                <motion.div className={classes.cards} variants={listMotion.container} initial="hidden" animate="visible">
                  {groupByDepartment(rows).flatMap((group) => [
                    <motion.div key={`dept-${group.key}`} variants={listMotion.item} className={classes.cardDeptHead}>
                      {group.name}
                      <span className={classes.deptCount}> · {group.rows.length}</span>
                    </motion.div>,
                    ...group.rows.map((row) => {
                    return (
                      <motion.div
                        key={row.schedule.id}
                        variants={listMotion.item}
                        className={classes.scheduleCard}
                        data-openable={canOpen || undefined}
                        onClick={canOpen ? () => goToTable(row.schedule.id) : undefined}
                      >
                        <div className={classes.cardTop}>
                          <span className={classes.nameText}>
                            <span className={classes.nameLine}>{row.schedule.name}</span>
                            <span className={classes.subLine}>
                              {row.employeeCount} {row.employeeCount === 1 ? 'person' : 'people'}
                              {creator(row) && ` · by ${creator(row)}`}
                            </span>
                            {fillBadge(row, { mt: 4 })}
                          </span>
                          <span className={classes.cardTotal}>
                            <Count value={row.workDays} />
                            <span className={classes.cardTotalLabel}>working days</span>
                          </span>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label="View printed version"
                            onClick={(event) => {
                              event.stopPropagation();
                              setViewingPrint(row.schedule.id);
                            }}
                          >
                            <ViewIcon />
                          </ActionIcon>
                        </div>
                        {[
                          ['Shifts', SHIFT_COLUMNS],
                          ['Days', DAY_COLUMNS],
                        ].map(([group, columns]) => (
                          <div key={group} className={classes.cardGroup}>
                            <span className={classes.cardGroupLabel}>{group}</span>
                            <div className={classes.cardStats} style={{ '--stats': columns.length }}>
                              {columns.map((col) => (
                                <span key={col.key} className={classes.cardStat} title={col.title}>
                                  <Count value={row[col.key]} />
                                  <span className={classes.cardStatLabel}>
                                    {col.tone && <span className={classes.toneDot} data-tone={col.tone} />}
                                    {col.label}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </motion.div>
                    );
                    }),
                  ])}
                </motion.div>
              </>
            )}
            </motion.div>
            </AnimatePresence>
          </section>
        ))}
      </div>

      {viewingPrint && <SchedulePrintView scheduleId={viewingPrint} onClose={() => setViewingPrint(null)} />}

      <Modal
        opened={Boolean(creating)}
        onClose={() => setCreating(false)}
        title={
          <Text component="span" fw={600} size="lg">
            Create schedule
          </Text>
        }
        size={creating === 'pick' ? 'min(1100px, 95vw)' : '95vw'}
        classNames={{ content: classes.tallContent, body: classes.tallBody }}
        radius="lg"
        padding="xl"
        centered
        overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
      >
        {creating === 'pick' && (
          <PresetPicker
            presets={usablePresets}
            departments={scopedDepartments}
            employees={employees}
            statuses={statuses}
            positions={positions}
            schedules={schedules}
            year={browser.year}
            month={browser.month}
            initialPeriod={createPeriod}
            onCreate={handleCreateSchedule}
            onNew={(period) => {
              setCreatePeriod(period);
              setCreating('new');
            }}
            onCancel={() => setCreating(false)}
          />
        )}
        {creating === 'new' && (
          <CreateScheduleForm
            departments={scopedDepartments}
            selectableIds={scope.ids}
            employees={employees}
            positions={positions}
            statuses={statuses}
            schedules={schedules}
            shifts={shifts}
            initialYear={browser.year}
            initialMonth={browser.month}
            initialPeriod={createPeriod}
            onSave={handleCreateSchedule}
            onCancel={() => setCreating(false)}
          />
        )}
      </Modal>

      <PresetsDialog
        opened={managingPresets}
        onClose={() => setManagingPresets(false)}
        departments={scopedDepartments}
        selectableIds={scope.ids}
        employees={employees}
        positions={positions}
        statuses={statuses}
        presets={presets}
        onSavePreset={savePreset}
        onDeletePreset={deletePreset}
      />
    </div>
  );
}
