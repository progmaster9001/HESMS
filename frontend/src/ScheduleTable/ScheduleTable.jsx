import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Group, Paper, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { updateSchedule, useScheduleById, useShifts } from '../hooks/useSchedules';
import { usePrintSettings } from '../hooks/useSettings';
import { useHolidays } from '../hooks/useHolidays';
import { holidaysByDate } from '../constants/holidays';
import { ADMIN_ROLE } from '../constants/roles';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { getErrorMessage } from '../utils/apiErrors';
import ScheduleFooter from './ScheduleFooter';
import ScheduleHeader from './ScheduleHeader';
import ScheduleRow from './ScheduleRow';
import { useCanUnlockPastSchedules, useDepartmentScope, usePermissions, usePermissionsState } from '../Layout/PermissionsContext';
import { useSidebarMoving } from '../Layout/SidebarMotion';
import { AddEmployeesDialog, ScheduleDetailsDialog } from './ScheduleDetailsDialogs';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import PrintDialog from './PrintDialog';
import PrintPreview from './PrintPreview';
import PrintSheet from './PrintSheet';
import VersionHistoryDialog from './VersionHistoryDialog';
import SchedulePrint from './SchedulePrint';
import ScheduleToolbar from './ScheduleToolbar';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { buildScheduleView, rosterLineOf, scheduleSignatories } from './scheduleUtils';
import useCellSelection from './useCellSelection';
import useDayResize, { MIN_CELL_W } from './useDayResize';
import useSchedule from './useSchedule';
import classes from './ScheduleTable.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

// A roster member with no shift codes assigned yet (a stable reference, so their cells stay memoized).
const NO_OPTIONS = [];
// Folded totals (useDayResize): just Total Working Days.
const FOLDED_TOTAL_COLUMNS = TOTAL_COLUMNS.filter((col) => col.key === 'workDays');
// A row's height as a share of a day's width: day cells a little wider than tall (5 : 4) — and never
// under MIN_ROW_H, the least that still holds a name over its position.
const DAY_ASPECT = 0.8;
const MIN_ROW_H = 32;

/**
 * Monthly shift schedule; users only edit which shift code sits in each cell.
 *
 *   <Route path="/schedule/table" element={<ScheduleTable />} />
 *
 * Which schedule to show comes from the URL (?schedule=<id>) — set by the schedule browser, not
 * by anything on this page — so a particular one can still be bookmarked, shared, or restored
 * with the browser's back button. The schedule (GET /schedules/:id), its department, employees,
 * shift codes, saved shifts and print settings all load through the data layer (src/hooks/).
 *
 * Edits are a local draft until Save is clicked (see useSchedule.js) — the toolbar's Print
 * button is disabled until the current draft has been saved. Delete removes this schedule
 * entirely — its shift data and its record (after confirming) — and returns to the schedule
 * browser.
 *
 * The Print button opens the print options (PrintDialog.jsx, with a sketch of the page) — positions
 * under the names, only the total manpower row, the legend, the remarks & holidays — and from there the browser's print dialog, using
 * whatever header image / signatories / paper size are currently set on the Print Settings page.
 */
export default function ScheduleTable() {
  const [searchParams] = useSearchParams();
  const record = useScheduleById(searchParams.get('schedule') ?? undefined);
  const departments = useDepartments();
  const employees = useEmployeeDirectory();
  const positions = usePositions();
  const shiftCodes = useShiftCodes();
  const shifts = useShifts();
  const print = usePrintSettings();

  return (
    <DataState
      state={combineResources(record, departments, employees, positions, shiftCodes, shifts, print)}
      loadingLabel="Loading schedule…"
      errorTitle="Unable to load this schedule."
      card
    >
      {() => (
        <ScheduleTableView
          record={record.data}
          departments={departments.data}
          employees={employees.data}
          positions={positions.data}
          shiftCodes={shiftCodes.data}
          savedShifts={shifts.data}
          settings={print.settings}
        />
      )}
    </DataState>
  );
}

function ScheduleTableView({ record, departments, employees, positions, shiftCodes, savedShifts, settings }) {
  const schedule = useSchedule({ schedule: record, departments, employees, shiftCodes, savedShifts, positions });
  const { days } = schedule;
  const navigate = useNavigate();
  // Schedule privileges (Users > Access matrix): Edit covers filling in shifts, Save and Clear;
  // Delete covers Delete schedule. Without Edit the schedule doesn't open at all (see below).
  const can = usePermissions('schedule');
  // With Employees view, a name opens that employee's Attendance & shifts tab.
  const canViewEmployees = usePermissions('employees').view;
  // The employee page opens on this schedule's month (1–12 in the address) and period.
  const attendanceQuery = `year=${schedule.year}&month=${schedule.month + 1}&period=${schedule.period}`;

  // Leaving with unsaved changes — Back, the menu, an employee's name, the browser's back button —
  // asks first; so does closing or reloading the tab (the browser's own question). Not after Delete.
  const leaving = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !leaving.current &&
      schedule.isDirty &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
  );
  useEffect(() => {
    if (!schedule.isDirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [schedule.isDirty]);

  // Ctrl+Z undoes the last unsaved change, Ctrl+Y (or Ctrl+Shift+Z) redoes it — not while typing
  // in a field or with a dialog open.
  const undoRef = useRef(null);
  useEffect(() => {
    undoRef.current = { undo: schedule.undo, redo: schedule.redo };
  });
  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) undoRef.current?.redo();
      else undoRef.current?.undo();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  const canUnlockPast = useCanUnlockPastSchedules();
  const scope = useDepartmentScope();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // "Clear shown shifts" asks first; what it clears is still only the draft (Undo brings it back).
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [printRequestId, setPrintRequestId] = useState(0);
  // The version history (every save kept by the server): previewed, or put back on the page.
  const [showingHistory, setShowingHistory] = useState(false);
  // Print opens the preview with its options first; its Print prints with the options chosen there.
  const [choosingPrint, setChoosingPrint] = useState(false);
  const [printOptions, setPrintOptions] = useState({ showPositions: true, manpowerOnly: false, showLegend: true, showRemarks: true });
  // The name, signatories and notes are changed in Schedule details and saved straight away,
  // separately from the shifts (unsaved shift edits are kept).
  // Adding employees (the row under the table) and taking one off (the button at a row's left, asked
  // first): staged like the shifts, saved with Save, undone with Undo.
  const [addingEmployees, setAddingEmployees] = useState(false);
  const [removing, setRemoving] = useState(null); // { employee, name }
  const [editingDetails, setEditingDetails] = useState(false);
  const saveDetails = (patch) =>
    updateSchedule(record.id, { signatoryIds: record.signatoryIds ?? [], notes: record.notes ?? '', ...patch });
  // A save/delete the API refused (or couldn't be reached for).
  const [actionError, setActionError] = useState('');
  // Positions under the names on the printout, to start with in the Print dialog: this schedule's
  // own choice (from before it was chosen when printing), or Print Settings'.
  const showPositions = record?.showPositions ?? settings.showPositions ?? true;

  // Saves straight away — even when someone's over their leave credits (their balance just goes
  // negative; Home's "Leave credits exceeded" lists who).
  const handleSave = async () => {
    setActionError('');
    try {
      await schedule.save();
      notify.success('Schedule saved');
    } catch (error) {
      setActionError(`Schedule not saved: ${getErrorMessage(error)}`);
    }
  };

  // Falls back to just `/schedule` (today's month) when there's no configured schedule to read
  // a year/month off of — an unknown or already-deleted schedule id, say.
  const goBackToBrowser = () =>
    navigate(schedule.isConfigured ? `/schedule?year=${schedule.year}&month=${schedule.month}` : '/schedule');
  const handleDelete = async () => {
    setConfirmingDelete(false);
    setActionError('');
    try {
      await schedule.deleteSchedule();
      leaving.current = true;
      goBackToBrowser();
      notify.success('Schedule deleted');
    } catch (error) {
      setActionError(`Schedule not deleted: ${getErrorMessage(error)}`);
    }
  };

  // Moving an employee up or down the table: drag the handle before their name (mouse or touch), or
  // focus it and press ↑ / ↓. While dragging, the rows follow the pointer (`dragOrder`); letting go
  // stages the new order like any roster change — saved with Save, undone by Discard — and it's the
  // order the schedule prints in. Not on a locked schedule, or with only one person on it.
  const canReorder = !schedule.isLocked && can.edit && schedule.employees.length > 1;
  // Adding and removing: the same, though the last one can't be taken off (a schedule keeps one).
  const canChangeRoster = !schedule.isLocked && can.edit;
  const tbodyRef = useRef(null);
  const scrollerRef = useRef(null);
  const [dragOrder, setDragOrder] = useState(null); // { id, ids } while a row is being dragged
  const focusHandleOf = useRef(null); // keeps the keyboard on a moved row's handle
  const employeeById = new Map(schedule.employees.map((e) => [e.id, e]));
  const rowEmployees = dragOrder ? dragOrder.ids.map((id) => employeeById.get(id)).filter(Boolean) : schedule.employees;
  // The roster in a new order of the rows shown (anyone on it but not shown stays, at the end).
  const commitOrder = (ids) => {
    const shown = new Set(ids);
    schedule.setRoster([...ids, ...schedule.rosterIds.filter((id) => !shown.has(id))]);
  };
  const reorder = {
    onPointerDown: (event, id) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragOrder({ id, ids: schedule.employees.map((e) => e.id) });
    },
    onPointerMove: (event) => {
      if (!dragOrder) return;
      // Near the top or bottom of the table, it scrolls along (the page, once the table can't).
      const edge = 60;
      const box = scrollerRef.current?.getBoundingClientRect();
      const step = box && event.clientY < box.top + edge ? -14 : box && event.clientY > box.bottom - edge ? 14 : 0;
      if (step) {
        const before = scrollerRef.current.scrollTop;
        scrollerRef.current.scrollBy(0, step);
        if (scrollerRef.current.scrollTop === before) window.scrollBy(0, step);
      }
      // The row under the pointer (or the first / last, past either end) takes the dragged one's place.
      const rows = [...(tbodyRef.current?.querySelectorAll('tr[data-employee-id]') ?? [])];
      if (rows.length === 0) return;
      const over =
        rows.find((row) => {
          const box = row.getBoundingClientRect();
          return event.clientY >= box.top && event.clientY < box.bottom;
        }) ?? (event.clientY < rows[0].getBoundingClientRect().top ? rows[0] : rows[rows.length - 1]);
      const overId = over.dataset.employeeId;
      if (overId === dragOrder.id) return;
      const ids = dragOrder.ids.filter((id) => id !== dragOrder.id);
      ids.splice(dragOrder.ids.indexOf(overId), 0, dragOrder.id);
      setDragOrder({ ...dragOrder, ids });
    },
    onPointerUp: () => {
      if (!dragOrder) return;
      if (dragOrder.ids.some((id, index) => id !== schedule.employees[index]?.id)) commitOrder(dragOrder.ids);
      setDragOrder(null);
    },
    onPointerCancel: () => setDragOrder(null),
    onKeyDown: (event, id) => {
      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (!step) return;
      event.preventDefault();
      const ids = schedule.employees.map((e) => e.id);
      const from = ids.indexOf(id);
      const to = from + step;
      if (to < 0 || to >= ids.length) return;
      [ids[from], ids[to]] = [ids[to], ids[from]];
      commitOrder(ids);
      focusHandleOf.current = id;
    },
  };
  // A row moved with the keyboard is re-placed in the page, which loses its focus: give it back.
  useEffect(() => {
    if (!focusHandleOf.current) return;
    tbodyRef.current?.querySelector(`[data-drag-handle="${focusHandleOf.current}"]`)?.focus();
    focusHandleOf.current = null;
  });

  // Holidays in this period (Holidays page): each day carries its holiday (`holiday`); its day
  // heading is outlined in the holiday kind's color.
  const holidays = useHolidays().data;
  const shownDays = useMemo(() => {
    const holidayOn = holidaysByDate(holidays, days);
    return days.map((day) => (holidayOn.has(day.key) ? { ...day, holiday: holidayOn.get(day.key) } : day));
  }, [holidays, days]);

  // The shift codes used in this schedule (as it stands), in the shift code list's order, with their
  // times: shown in the toolbar.
  const usedCodes = new Set(schedule.employees.flatMap((e) => days.map((d) => schedule.shifts[e.id]?.[d.key]).filter(Boolean)));
  // Each with its times for this schedule's department and sub-departments.
  const legend = shiftCodes.filter((s) => usedCodes.has(s.code)).map((s) => ({ ...s, ranges: schedule.timesByCode[s.code] ?? s.ranges }));

  // Admins may take every row's ID, name and position again: asked first, then waits for Save.
  const isAdmin = usePermissionsState().role === ADMIN_ROLE;
  const [confirmingRefresh, setConfirmingRefresh] = useState(false);

  // Small screens: hide the ID column and use tighter sizing.
  const compact = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const showMeta = !compact;

  // The Employee column's width, dragged from the days' edge beside it (the days and totals fill
  // what's left) — and what's hidden or folded: the Employee column (not on a phone, which has no ID column to fall
  // back on), the total columns (to Total Working Days), the totals rows (to the manpower one).
  const dayResize = useDayResize({ dayCount: days.length, totalCount: TOTAL_COLUMNS.length, keptTotalCount: FOLDED_TOTAL_COLUMNS.length, canHideName: showMeta });
  const showName = !dayResize.widths.hideName;
  const totalColumns = dayResize.widths.hideTotals ? FOLDED_TOTAL_COLUMNS : TOTAL_COLUMNS;

  // Days a little wider than tall: every row DAY_ASPECT of a day's width tall (never under
  // MIN_ROW_H) — measured, since the days share whatever room the other columns leave.
  const [daySize, setDaySize] = useState(null);
  useEffect(() => {
    const firstDay = scrollerRef.current?.querySelector('[data-col="first-day"]');
    if (!firstDay) return undefined;
    const observer = new ResizeObserver(() => setDaySize(firstDay.getBoundingClientRect().width));
    observer.observe(firstDay);
    return () => observer.disconnect();
  }, [schedule.isConfigured, days.length]);

  // While the sidebar widens or narrows (the page sliding with it), the table holds the width it
  // had — clipped, or with a gap at its right, for that moment — and takes the new one once, when the
  // slide ends: laying every day out again on each frame of it is what made it lag.
  const sidebarMoving = useSidebarMoving();
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const table = scroller?.querySelector('table');
    if (!sidebarMoving || !table) return undefined;
    const width = `${table.getBoundingClientRect().width}px`;
    table.style.width = width;
    table.style.maxWidth = width;
    scroller.style.overflowX = 'hidden';
    return () => {
      table.style.width = '';
      table.style.maxWidth = '';
      scroller.style.overflowX = '';
    };
  }, [sidebarMoving]);

  const metaColumns = (showMeta ? 1 : 0) + (showName ? 1 : 0);
  // The day cells as a spreadsheet: selected by clicking, copied, cut, pasted and cleared with the
  // keyboard; a cell's shift list opens on Enter, a double-click or typing.
  const cells = useCellSelection({
    employees: schedule.employees,
    days,
    shifts: schedule.shifts,
    optionsOf: (employeeId) => schedule.shiftCodesByEmployee[employeeId] ?? NO_OPTIONS,
    setShifts: schedule.setShifts,
    locked: schedule.isLocked || !can.edit,
  });
  // Who signs the printout: the employees picked for this schedule (Create Schedule / preset),
  // then the approver set in Print Settings. Names/positions come from the live employee records.
  // While "Update names & positions" waits for Save, as they are now (Save keeps that).
  const signatories = scheduleSignatories(schedule.rowsRefreshPending ? { ...record, signatories: null } : record, employees, days[days.length - 1]?.key, positions, settings);
  // Each row's ID, name and position as kept on the schedule (anyone just added: as of now).
  const lineOf = rosterLineOf(schedule.employeeLines, days[days.length - 1]?.key, positions, settings);
  const rangeLabel = days.length > 0 ? `${schedule.monthLabel}, days ${days[0].day}–${days[days.length - 1].day}` : '';

  // The table fills its container, the days and totals sharing what the ID and Employee columns
  // leave; only when that would make them narrower than MIN_CELL_W does it stop shrinking and scroll.
  const minWidth = `calc(${showMeta ? 'var(--id-w) + ' : ''}${showName ? 'var(--name-w) + ' : ''}${
    (days.length + totalColumns.length) * MIN_CELL_W
  }px)`;

  // Opening a schedule takes the Schedule Edit privilege (anyone who sees the list can look at its
  // printed version there instead) — even by typing its URL.
  if (!can.edit) {
    return (
      <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
        <div className={classes.promptState}>
          <Text fw={600}>You can&apos;t open schedules</Text>
          <Text size="sm" c="dimmed">
            Opening a schedule needs the Schedule Edit privilege. You can still view its printed version from the schedule
            list (the eye button).
          </Text>
          <Button variant="light" mt="sm" onClick={goBackToBrowser}>
            Back to schedules
          </Button>
        </div>
      </Paper>
    );
  }

  // A schedule for a department outside the signed-in user's limit (Users page) isn't theirs to open
  // — even by typing its URL.
  if (schedule.isConfigured && !scope.allows(schedule.department?.id)) {
    return (
      <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
        <div className={classes.promptState}>
          <Text fw={600}>You don&apos;t have access to this schedule</Text>
          <Text size="sm" c="dimmed">
            It belongs to a department you&apos;re not set up to work with. Go back to the schedule browser.
          </Text>
          <Button variant="light" mt="sm" onClick={goBackToBrowser}>
            Back to schedules
          </Button>
        </div>
      </Paper>
    );
  }

  return (
    // Off a phone the page is exactly the window's height: the toolbar, then the table filling the
    // rest (it scrolls inside, both ways, its header and totals staying in view). On a phone the
    // page scrolls as a whole instead.
    <Paper withBorder radius="lg" shadow="xs" className={classes.card} data-fill={!compact || undefined}>
      <ScheduleToolbar
        legend={legend}
        onRefreshRows={isAdmin && can.edit ? () => setConfirmingRefresh(true) : undefined}
        department={schedule.department}
        scheduleName={schedule.name}
        rangeLabel={rangeLabel}
        employeeCount={schedule.employees.length}
        isConfigured={schedule.isConfigured}
        isSaved={schedule.isSaved}
        isSaving={schedule.isSaving}
        isDirty={schedule.isDirty}
        clipboard={cells.clip}
        locked={schedule.isLocked}
        canEdit={can.edit}
        canDelete={can.delete}
        onClearShifts={() => setConfirmingClear(true)}
        canUndo={schedule.canUndo}
        onUndo={schedule.undo}
        onSave={handleSave}
        onDelete={() => setConfirmingDelete(true)}
        onPrint={() => setChoosingPrint(true)}
        onBack={goBackToBrowser}
        notes={record?.notes ?? ''}
        onEditDetails={() => setEditingDetails(true)}
        onShowHistory={() => setShowingHistory(true)}
      />

      {record && (
        <>
          <AddEmployeesDialog
            opened={addingEmployees}
            record={record}
            currentIds={schedule.rosterIds}
            employees={employees}
            departments={departments}
            onConfirm={schedule.setRoster}
            onClose={() => setAddingEmployees(false)}
          />
          <ScheduleDetailsDialog
            opened={editingDetails}
            record={record}
            employees={employees}
            departments={departments}
            positions={positions}
            onSave={saveDetails}
            onClose={() => setEditingDetails(false)}
          />
        </>
      )}

      {actionError && (
        <Alert color={STATUS_COLORS.danger} variant="light" radius={0} withCloseButton onClose={() => setActionError('')} role="alert">
          {actionError}
        </Alert>
      )}

      {schedule.isConfigured && schedule.isPastMonth && (
        <Alert color={schedule.isLocked ? STATUS_COLORS.neutral : STATUS_COLORS.warning} variant="light" radius={0}>
          <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Text size="sm">
              {schedule.isLocked
                ? "This is a past month — editing is locked to protect historical records."
                : 'Editing unlocked for this visit — changes to this past month are allowed.'}
            </Text>
            {/* Unlocking needs Edit plus "Can unlock past schedules" (Users page); Admins always may. */}
            {schedule.isLocked && can.edit && canUnlockPast && (
              <Button size="compact-sm" variant="outline" color="gray" onClick={schedule.unlock}>
                Unlock to edit
              </Button>
            )}
            {schedule.isLocked && can.edit && !canUnlockPast && (
              <Text size="xs" c="dimmed">
                You aren&apos;t allowed to unlock past schedules.
              </Text>
            )}
          </Group>
        </Alert>
      )}


      <ConfirmDeleteModal
        opened={confirmingDelete}
        title="Delete this schedule?"
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteModal
        opened={blocker.state === 'blocked'}
        title="Leave without saving?"
        description="Your changes to this schedule haven't been saved."
        confirmLabel="Leave"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />

      <ConfirmDeleteModal
        opened={removing !== null}
        title={`Remove ${removing?.name ?? 'this employee'} from this schedule?`}
        description={null}
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          schedule.setRoster(schedule.rosterIds.filter((id) => id !== removing.employee.id));
          setRemoving(null);
        }}
      />

      <ConfirmDeleteModal
        opened={confirmingClear}
        title="Clear shown shifts?"
        description={null}
        confirmLabel="Clear"
        onCancel={() => setConfirmingClear(false)}
        onConfirm={() => {
          schedule.clearShifts();
          setConfirmingClear(false);
        }}
      />

      <ConfirmDeleteModal
        opened={confirmingRefresh}
        title="Update names and positions?"
        description="Every employee's ID number, name and position on this schedule, and its signatories', is taken again from their record (and Print Settings' name options), replacing the ones it was made with. Nothing changes until you Save; Discard changes undoes it."
        confirmLabel="Update"
        onCancel={() => setConfirmingRefresh(false)}
        onConfirm={() => {
          schedule.refreshEmployeeRows();
          setConfirmingRefresh(false);
        }}
      />

      {!schedule.isConfigured ? (
        <div className={classes.promptState}>
          <Text fw={600}>No schedule selected</Text>
          <Text size="sm" c="dimmed">
            Go back to the schedule browser to open or create one.
          </Text>
        </div>
      ) : (
        <>
          <VersionHistoryDialog
            opened={showingHistory}
            onClose={() => setShowingHistory(false)}
            scheduleId={record?.id}
            locked={schedule.isLocked || !can.edit}
            onRestore={schedule.loadVersion}
            renderPreview={(snapshot, version) => {
              // That version's printout: its roster, shifts, name and notes on this schedule.
              const shiftMap = {};
              for (const { employeeId, date, code } of snapshot.shifts) shiftMap[employeeId] = { ...shiftMap[employeeId], [date]: code };
              const view = buildScheduleView({
                schedule: { ...record, name: snapshot.name, employeeIds: snapshot.employeeIds, notes: snapshot.notes },
                departments,
                employees,
                shiftCodes,
                shifts: shiftMap,
              });
              return (
                <PrintPreview title={snapshot.name || schedule.department?.name} subtitle={rangeLabel} paperKey={settings.paper}>
                  <PrintSheet
                    schedule={view}
                    settings={settings}
                    signatories={signatories}
                    positions={positions}
                    notes={snapshot.notes}
                    showPositions={showPositions}
                    holidays={holidays}
                    createdAt={record?.createdAt}
                    updatedAt={version.at}
                  />
                </PrintPreview>
              );
            }}
          />
          <PrintDialog
            opened={choosingPrint}
            onClose={() => setChoosingPrint(false)}
            onPrint={(options) => {
              setPrintOptions(options);
              setChoosingPrint(false);
              setPrintRequestId((id) => id + 1);
            }}
            settings={settings}
            defaultShowPositions={showPositions}
          />
          <SchedulePrint
            schedule={schedule}
            settings={{ ...settings, showLegend: printOptions.showLegend }}
            signatories={signatories}
            positions={positions}
            notes={record?.notes ?? ''}
            showPositions={printOptions.showPositions}
            manpowerOnly={printOptions.manpowerOnly}
            showRemarks={printOptions.showRemarks}
            createdAt={record?.createdAt}
            updatedAt={record?.updatedAt}
            requestId={printRequestId}
          />

          {/* The schedule's notes (printed in the box at the top right) show in the toolbar's Notes
              button's tooltip, so the table keeps the whole window under the toolbar. */}
          <Box
            ref={scrollerRef}
            className={classes.scroller}
            data-compact={compact || undefined}
            data-dragging={dragOrder ? true : undefined}
            data-resizing={dayResize.resizing || undefined}
            data-hide-name={dayResize.widths.hideName || undefined}
            data-hide-totals={dayResize.widths.hideTotals || undefined}
            data-hide-footer={dayResize.widths.hideFooter || undefined}
            onPointerDown={dayResize.onPointerDown}
            onDoubleClick={dayResize.onDoubleClick}
            style={
              daySize
                ? {
                    ...dayResize.style,
                    '--row-h': `${Math.max(MIN_ROW_H, Math.round(daySize * DAY_ASPECT))}px`,
                    // A day's width as drawn (the totals' too), which their figures and headings size to.
                    '--day-w': `${daySize}px`,
                  }
                : dayResize.style
            }
          >
            <Table className={classes.table} withRowBorders={false} style={{ minWidth }}>
              {/* ID and Employee have their widths; the days and totals share the rest equally (a
                  total as wide as a day), so widening Employee or showing the folded totals pushes
                  them narrower rather than covering them. */}
              <colgroup>
                {showMeta && <col style={{ width: 'var(--id-w)' }} />}
                {showName && <col style={{ width: 'var(--name-w)' }} />}
                {days.map((day) => (
                  <col key={day.key} />
                ))}
                {totalColumns.map((col) => (
                  <col key={col.key} />
                ))}
              </colgroup>

              <ScheduleHeader
                days={shownDays}
                monthLabel={schedule.monthLabel}
                columnHeaders={schedule.columnHeaders}
                showMeta={showMeta}
                showName={showName}
                totalColumns={totalColumns}
              />

              <Table.Tbody ref={tbodyRef}>
                {schedule.employees.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={metaColumns + days.length + totalColumns.length} className={classes.emptyCell}>
                      Nobody's in this schedule.
                    </Table.Td>
                  </Table.Tr>
                )}

                {rowEmployees.map((employee) => (
                  <ScheduleRow
                    key={employee.id}
                    employee={employee}
                    line={lineOf(employee)}
                    days={shownDays}
                    shifts={schedule.shifts[employee.id]}
                    totals={schedule.rowTotals[employee.id]}
                    showMeta={showMeta}
                    showName={showName}
                    totalColumns={totalColumns}
                    shiftByCode={schedule.shiftByCode}
                    options={schedule.shiftCodesByEmployee[employee.id] ?? NO_OPTIONS}
                    locked={schedule.isLocked || !can.edit}
                    cells={cells}
                    canOpenEmployee={canViewEmployees}
                    onRemove={canChangeRoster && schedule.employees.length > 1 ? (employee, name) => setRemoving({ employee, name }) : undefined}
                    attendanceQuery={attendanceQuery}
                    reorder={canReorder ? reorder : undefined}
                    dragging={dragOrder?.id === employee.id}
                  />
                ))}

                {/* Adding employees: a row across the table under the last one. */}
                {canChangeRoster && (
                  <Table.Tr className={classes.addRow}>
                    <Table.Td colSpan={metaColumns + days.length + totalColumns.length} className={classes.addCell}>
                      <button type="button" className={classes.addRowButton} onClick={() => setAddingEmployees(true)}>
                        <span className={classes.addRowLabel}>
                          <PlusIcon width={14} height={14} />
                          Add employee
                        </span>
                      </button>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>

              <ScheduleFooter
                days={shownDays}
                footerTotals={schedule.footerTotals}
                columnTotals={schedule.columnTotals}
                showMeta={showMeta}
                showName={showName}
                totalColumns={totalColumns}
                folded={dayResize.widths.hideFooter}
              />
            </Table>
          </Box>

        </>
      )}
    </Paper>
  );
}
