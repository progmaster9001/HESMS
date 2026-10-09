import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Box, Button, Group, Paper, Stack, Table, Text } from '@mantine/core';
import Modal from '../components/Modal';
import { useMediaQuery } from '@mantine/hooks';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { updateSchedule, useScheduleById, useShifts } from '../hooks/useSchedules';
import { usePrintSettings } from '../hooks/useSettings';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { getErrorMessage } from '../utils/apiErrors';
import ScheduleFooter from './ScheduleFooter';
import ScheduleHeader from './ScheduleHeader';
import ScheduleRow from './ScheduleRow';
import { useCanUnlockPastSchedules, useDepartmentScope, usePermissions } from '../Layout/PermissionsContext';
import { EmployeesDialog, NotesDialog, SignatoriesDialog } from './ScheduleDetailsDialogs';
import SchedulePrint from './SchedulePrint';
import ScheduleToolbar from './ScheduleToolbar';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { buildSignatories } from './scheduleUtils';
import useSchedule from './useSchedule';
import classes from './ScheduleTable.module.css';

// A roster member with no shift codes assigned yet (a stable reference, so their cells stay memoized).
const NO_OPTIONS = [];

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
 * The Print button opens the browser's print dialog immediately, using whatever header
 * image / signatories / paper size are currently set on the Print Settings page.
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
  const schedule = useSchedule({ schedule: record, departments, employees, shiftCodes, savedShifts });
  const { days } = schedule;
  const navigate = useNavigate();
  // Schedule privileges (Users > Access matrix): Edit covers filling in shifts, Save and Clear;
  // Delete covers Delete schedule. Without Edit the schedule doesn't open at all (see below).
  const can = usePermissions('schedule');
  // With Employees view, a name opens that employee's Attendance & shifts tab — asking first when
  // there are unsaved edits here, which leaving would lose.
  const canViewEmployees = usePermissions('employees').view;
  // The employee page opens on this schedule's month (1–12 in the address) and period.
  const attendanceQuery = `year=${schedule.year}&month=${schedule.month + 1}&period=${schedule.period}`;
  const [leavingFor, setLeavingFor] = useState(null); // an employee whose page to open, past the unsaved edits
  const openEmployee = (event, employee) => {
    if (!schedule.isDirty || event.ctrlKey || event.metaKey || event.shiftKey) return; // a new tab keeps this one
    event.preventDefault();
    setLeavingFor(employee);
  };
  const canUnlockPast = useCanUnlockPastSchedules();
  const scope = useDepartmentScope();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [printRequestId, setPrintRequestId] = useState(0);
  // Signatories and notes are changed in their own dialogs and saved straight away, separately from
  // the shifts (unsaved shift edits are kept).
  const [editingEmployees, setEditingEmployees] = useState(false);
  const [editingSignatories, setEditingSignatories] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const saveDetails = (patch) =>
    updateSchedule(record.id, { signatoryIds: record.signatoryIds ?? [], notes: record.notes ?? '', ...patch });
  // A save/delete the API refused (or couldn't be reached for).
  const [actionError, setActionError] = useState('');
  // Positions under the names on the printout: this schedule's own choice, or Print Settings'.
  // Choosing the same as Print Settings goes back to following it (null).
  const showPositions = record?.showPositions ?? settings.showPositions ?? true;
  const changeShowPositions = async (checked) => {
    setActionError('');
    try {
      await saveDetails({ showPositions: checked === (settings.showPositions ?? true) ? null : checked });
    } catch (error) {
      setActionError(`Not saved: ${getErrorMessage(error)}`);
    }
  };

  // Saving is refused while anyone's over their leave credits — instead of saving, this shows
  // who, so the schedule can be fixed first.
  const [showingOverages, setShowingOverages] = useState(false);
  const handleSave = async () => {
    setActionError('');
    try {
      if (!(await schedule.save())) setShowingOverages(schedule.leaveCreditOverages.length > 0);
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
      goBackToBrowser();
    } catch (error) {
      setActionError(`Schedule not deleted: ${getErrorMessage(error)}`);
    }
  };

  // Small screens: hide the ID column and use tighter sizing.
  const compact = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const showMeta = !compact;

  const metaColumns = showMeta ? 2 : 1;
  // Who signs the printout: the employees picked for this schedule (Create Schedule / preset),
  // then the approver set in Print Settings. Names/positions come from the live employee records.
  const signatories = buildSignatories(employees, schedule.schedule?.signatoryIds, days[days.length - 1]?.key, positions, settings);
  const rangeLabel = days.length > 0 ? `${schedule.monthLabel}, days ${days[0].day}–${days[days.length - 1].day}` : '';

  // Lets the table stay as wide as its content and scroll inside the container.
  const minWidth = `calc(${showMeta ? 'var(--id-w) + ' : ''}var(--name-w) + ${
    days.length
  } * var(--cell-w) + ${TOTAL_COLUMNS.length} * var(--total-w))`;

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
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <ScheduleToolbar
        department={schedule.department}
        scheduleName={schedule.name}
        rangeLabel={rangeLabel}
        employeeCount={schedule.employees.length}
        isConfigured={schedule.isConfigured}
        isSaved={schedule.isSaved}
        isSaving={schedule.isSaving}
        isDirty={schedule.isDirty}
        locked={schedule.isLocked}
        canEdit={can.edit}
        canDelete={can.delete}
        onClearShifts={schedule.clearShifts}
        onDiscard={() => setConfirmingDiscard(true)}
        onSave={handleSave}
        onDelete={() => setConfirmingDelete(true)}
        onPrint={() => setPrintRequestId((id) => id + 1)}
        onBack={goBackToBrowser}
        hasNotes={Boolean(record?.notes)}
        onEditEmployees={() => setEditingEmployees(true)}
        onEditSignatories={() => setEditingSignatories(true)}
        onEditNotes={() => setEditingNotes(true)}
        showPositions={showPositions}
        onShowPositionsChange={changeShowPositions}
      />

      {record && (
        <>
          <EmployeesDialog
            opened={editingEmployees}
            record={record}
            currentIds={schedule.rosterIds}
            employees={employees}
            departments={departments}
            onConfirm={schedule.setRoster}
            onClose={() => setEditingEmployees(false)}
          />
          <SignatoriesDialog
            opened={editingSignatories}
            record={record}
            employees={employees}
            departments={departments}
            positions={positions}
            onSave={saveDetails}
            onClose={() => setEditingSignatories(false)}
          />
          <NotesDialog opened={editingNotes} record={record} onSave={saveDetails} onClose={() => setEditingNotes(false)} />
        </>
      )}

      {actionError && (
        <Alert color="red" variant="light" radius={0} withCloseButton onClose={() => setActionError('')} role="alert">
          {actionError}
        </Alert>
      )}

      {schedule.isConfigured && schedule.isPastMonth && (
        <Alert color={schedule.isLocked ? 'gray' : 'yellow'} variant="light" radius={0}>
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

      <Modal
        opened={showingOverages}
        onClose={() => setShowingOverages(false)}
        title={<Text fw={600}>Can't save — leave credits exceeded</Text>}
        centered
        radius="lg"
      >
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            These employees have more leave-consuming shifts scheduled than leave credits left. Remove or
            change those shifts (or add credits from their employee page), then save again.
          </Text>
          <Stack gap="xs">
            {schedule.leaveCreditOverages.map(({ employee, balance, used, over }) => (
              <Paper key={employee.id} withBorder radius="md" p="sm">
                <Group justify="space-between" wrap="nowrap" gap="sm">
                  <div>
                    <Text size="sm" fw={600}>
                      {employee.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {balance} {balance === 1 ? 'credit' : 'credits'} available · {used} scheduled
                    </Text>
                  </div>
                  <Badge color="red" variant="light" tt="none">
                    {over} over
                  </Badge>
                </Group>
              </Paper>
            ))}
          </Stack>
          <Group justify="flex-end">
            <Button onClick={() => setShowingOverages(false)}>Got it</Button>
          </Group>
        </Stack>
      </Modal>

      <ConfirmDeleteModal
        opened={confirmingDelete}
        title="Delete this schedule?"
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
      />

      <ConfirmDeleteModal
        opened={leavingFor !== null}
        title="Leave without saving?"
        description={`This schedule has unsaved changes. Opening ${leavingFor?.name ?? 'the employee'}'s page throws them away.`}
        confirmLabel="Leave"
        onCancel={() => setLeavingFor(null)}
        onConfirm={() => navigate(`/employees/${leavingFor.id}?tab=attendance&${attendanceQuery}`)}
      />

      <ConfirmDeleteModal
        opened={confirmingDiscard}
        title="Discard unsaved changes?"
        description="Every shift you've changed since the last save goes back to what's saved. This can't be undone."
        confirmLabel="Discard"
        onCancel={() => setConfirmingDiscard(false)}
        onConfirm={() => {
          schedule.discardChanges();
          setConfirmingDiscard(false);
          setActionError('');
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
          <SchedulePrint
            schedule={schedule}
            settings={settings}
            signatories={signatories}
            positions={positions}
            notes={record?.notes ?? ''}
            showPositions={showPositions}
            requestId={printRequestId}
          />

          <Box className={classes.scroller} data-compact={compact || undefined}>
            <Table className={classes.table} withRowBorders={false} style={{ minWidth }}>
              {/* Fixed widths for every column except Employee, which takes the leftover space */}
              <colgroup>
                {showMeta && <col style={{ width: 'var(--id-w)' }} />}
                <col />
                {days.map((day) => (
                  <col key={day.key} style={{ width: 'var(--cell-w)' }} />
                ))}
                {TOTAL_COLUMNS.map((col) => (
                  <col key={col.key} style={{ width: 'var(--total-w)' }} />
                ))}
              </colgroup>

              <ScheduleHeader
                days={days}
                monthLabel={schedule.monthLabel}
                columnHeaders={schedule.columnHeaders}
                showMeta={showMeta}
              />

              <Table.Tbody>
                {schedule.employees.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={metaColumns + days.length + TOTAL_COLUMNS.length} className={classes.emptyCell}>
                      Nobody's in this schedule.
                    </Table.Td>
                  </Table.Tr>
                )}

                {schedule.employees.map((employee) => (
                  <ScheduleRow
                    key={employee.id}
                    employee={employee}
                    positions={positions}
                    days={days}
                    shifts={schedule.shifts[employee.id]}
                    totals={schedule.rowTotals[employee.id]}
                    showMeta={showMeta}
                    shiftByCode={schedule.shiftByCode}
                    options={schedule.shiftCodesByEmployee[employee.id] ?? NO_OPTIONS}
                    onChange={schedule.setShift}
                    locked={schedule.isLocked || !can.edit}
                    onOpenEmployee={canViewEmployees ? openEmployee : undefined}
                    attendanceQuery={attendanceQuery}
                  />
                ))}
              </Table.Tbody>

              <ScheduleFooter
                days={days}
                footerTotals={schedule.footerTotals}
                columnTotals={schedule.columnTotals}
                showMeta={showMeta}
              />
            </Table>
          </Box>

          {/* The schedule's notes, as they'll print under the table (and the legend). */}
          {record?.notes && (
            <div className={classes.notesPanel}>
              <Text size="sm" fw={600}>
                Notes
              </Text>
              <Text size="sm" className={classes.notesText}>
                {record.notes}
              </Text>
            </div>
          )}
        </>
      )}
    </Paper>
  );
}
