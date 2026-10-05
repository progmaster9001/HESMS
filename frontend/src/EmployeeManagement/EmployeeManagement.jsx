import { useState } from 'react';
import { Alert, Button, NumberInput, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import { PROTECTED_STATUS_NAMES } from '../constants/policy';
import { createDepartment, deleteDepartment, updateDepartment, useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { createPosition, deletePosition, updatePosition, usePositions } from '../hooks/usePositions';
import {
  createSalaryClassification,
  deleteSalaryClassification,
  updateSalaryClassification,
  useSalaryClassifications,
} from '../hooks/useSalaryClassifications';
import { updatePolicySettings, usePolicySettings } from '../hooks/useSettings';
import { createStatus, deleteStatus, updateStatus, useStatuses } from '../hooks/useStatuses';
import useAsyncAction from '../hooks/useAsyncAction';
import { usePermissions } from '../Layout/PermissionsContext';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import AttendanceDevicesPanel from './AttendanceDevicesPanel';
import UnmatchedPunchesPanel from './UnmatchedPunchesPanel';
import DepartmentManager from './DepartmentManager';
import EmployeeList from './EmployeeList';
import NamedListManager from './NamedListManager';
import PositionManager from './PositionManager';
import SalaryManager from './SalaryManager';
import classes from './EmployeeManagement.module.css';
import layout from './ManagerLayout.module.css';

const DESCRIPTIONS = {
  departments: 'The departments (and sub-departments) people can be assigned to.',
  positions:
    'Job titles, which department and salary classification each belongs to, and the suffix that comes with each one (e.g. RN).',
  salaries: 'Pay tiers positions are assigned to, shown on the employee form.',
  status: 'Employment status, shown as a badge on each employee.',
  'employees-config': 'Policy settings used elsewhere in Employee Management and the employee form.',
};

/**
 * Manage the people who show up in the schedule — plus the Departments, Positions, Salary
 * classifications and Statuses they're picked from, and the leave/overtime policy. Which one
 * shows is controlled from outside (the sidebar's Employee Management sub-items):
 *
 *   <EmployeeManagement view="employees" /> // 'employees' | 'departments' | 'positions' | 'salaries' | 'status' | 'employees-config'
 *
 * Each view loads exactly what it needs through the data layer (src/hooks/) and saves through it;
 * nothing here knows how the data is fetched or stored. Rules about what can't be
 * deleted while still in use (a department with employees, a position someone holds…) and the
 * cascades on rename (renaming a position renames it on every employee) are enforced by the API —
 * the buttons here are just disabled to match.
 *
 * The Employees list itself lives in EmployeeList.jsx (paginated by the API); clicking a row opens
 * /employees/:id (EmployeeDetail.jsx), where editing and deleting happen.
 */
export default function EmployeeManagement({ view = 'employees' }) {
  // What the acting user may do on this view's page (Users > Access matrix).
  const can = usePermissions(view === 'employees-config' ? 'employeesConfig' : view);

  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card} data-bleed>
      {view === 'employees' ? (
        <EmployeeList can={can} />
      ) : (
        <>
          <div className={classes.toolbar}>
            <Text size="sm" c="dimmed">
              {DESCRIPTIONS[view]}
            </Text>
          </div>
          <div className={classes.listPane}>
            {view === 'departments' && <DepartmentsView can={can} />}
            {view === 'positions' && <PositionsView can={can} />}
            {view === 'salaries' && <SalariesView can={can} />}
            {view === 'status' && <StatusesView can={can} />}
            {view === 'employees-config' && <PolicyView can={can} />}
          </div>
        </>
      )}
    </Paper>
  );
}

// Usage counts (and so the disabled Delete buttons) still come from the whole roster — see the
// technical-debt notes in docs/ARCHITECTURE.md (the API could return counts instead).

function DepartmentsView({ can }) {
  const departments = useDepartments();
  const employees = useEmployeeDirectory();
  const statuses = useStatuses();
  return (
    <DataState state={combineResources(departments, employees, statuses)} loadingLabel="Loading departments…" errorTitle="Unable to load departments.">
      {() => (
        <DepartmentManager
          departments={departments.data}
          employees={employees.data}
          statuses={statuses.data}
          allowAdd={can.add}
          allowEdit={can.edit}
          allowDelete={can.delete}
          onAdd={(name, parentId) => createDepartment({ name, parentId: parentId || '' })}
          onSave={(id, name, parentId) => updateDepartment(id, { name, parentId: parentId || '' })}
          onRemove={deleteDepartment}
        />
      )}
    </DataState>
  );
}

function PositionsView({ can }) {
  const positions = usePositions();
  const departments = useDepartments();
  const salaryClassifications = useSalaryClassifications();
  const employees = useEmployeeDirectory();
  const toPosition = (name, suffix, requiresLicense, departmentId, salaryClassificationId, canSign) => ({
    name,
    suffix,
    requiresLicense,
    canSign,
    departmentId,
    salaryClassificationId,
  });
  return (
    <DataState
      state={combineResources(positions, departments, salaryClassifications, employees)}
      loadingLabel="Loading positions…"
      errorTitle="Unable to load positions."
    >
      {() => (
        <PositionManager
          positions={positions.data}
          departments={departments.data}
          salaryClassifications={salaryClassifications.data}
          usageCount={(pos) => employees.data.filter((e) => e.position === pos.name).length}
          allowAdd={can.add}
          allowEdit={can.edit}
          allowDelete={can.delete}
          onAdd={(...fields) => createPosition(toPosition(...fields))}
          onSave={(id, ...fields) => updatePosition(id, toPosition(...fields))}
          onRemove={deletePosition}
        />
      )}
    </DataState>
  );
}

function SalariesView({ can }) {
  const salaryClassifications = useSalaryClassifications();
  const positions = usePositions();
  return (
    <DataState
      state={combineResources(salaryClassifications, positions)}
      loadingLabel="Loading salary classifications…"
      errorTitle="Unable to load salary classifications."
    >
      {() => (
        <SalaryManager
          classifications={salaryClassifications.data}
          usageCount={(c) => positions.data.filter((p) => p.salaryClassificationId === c.id).length}
          positionsOf={(c) => positions.data.filter((p) => p.salaryClassificationId === c.id)}
          unclassifiedCount={positions.data.filter((p) => !p.salaryClassificationId).length}
          allowAdd={can.add}
          allowEdit={can.edit}
          allowDelete={can.delete}
          onAdd={(name, amount) => createSalaryClassification({ name, amount })}
          onSave={(id, name, amount) => updateSalaryClassification(id, { name, amount })}
          onRemove={deleteSalaryClassification}
        />
      )}
    </DataState>
  );
}

function StatusesView({ can }) {
  const statuses = useStatuses();
  const employees = useEmployeeDirectory();
  return (
    <DataState state={combineResources(statuses, employees)} loadingLabel="Loading statuses…" errorTitle="Unable to load statuses.">
      {() => (
        <NamedListManager
          title="Status"
          singular="status"
          description="Employment status. Renaming one updates every employee who has it — pick a color for each so they're easy to tell apart at a glance, and configure whether it's schedulable and assignable to a department/position."
          items={statuses.data}
          withColor
          withSchedulingFlags
          protectedNames={PROTECTED_STATUS_NAMES}
          usageCount={(status) => employees.data.filter((e) => e.status === status.name).length}
          allowAdd={can.add}
          allowEdit={can.edit}
          allowDelete={can.delete}
          onAdd={(name, color, flags) => createStatus({ name, color, ...flags })}
          onRename={(id, name, color, flags) => updateStatus(id, { name, color, ...flags })}
          onRemove={deleteStatus}
        />
      )}
    </DataState>
  );
}

function PolicyView({ can }) {
  const policy = usePolicySettings();
  return (
    <DataState state={policy} loadingLabel="Loading configuration…" errorTitle="Unable to load configuration.">
      {() => (
        <div className={layout.page}>
          <div className={layout.sectionHead}>
            <Text fw={700}>Employee policy</Text>
            <Text size="xs" c="dimmed">
              Leave credits, the overtime limit, PRC reminders and the attendance rules. Saved together with Save
              configuration.
            </Text>
          </div>
          <PolicyForm saved={policy.data} canEdit={can.edit} />

          <div className={layout.sectionHead}>
            <Text fw={700}>Fingerprint attendance</Text>
            <Text size="xs" c="dimmed">
              The devices that send clock-ins and clock-outs, and punches from User IDs no employee has.
            </Text>
          </div>
          <div className={layout.grid2}>
            <AttendanceDevicesPanel canEdit={can.edit} />
            <UnmatchedPunchesPanel />
          </div>
        </div>
      )}
    </DataState>
  );
}

/** The attendance rules on Configuration, in minutes (see DEFAULT_POLICY in the backend's lib/domain.js). */
const ATTENDANCE_FIELDS = [
  { field: 'clockInWindowMinutes', label: 'Clock-in opens before start', max: 720 },
  { field: 'lateGraceMinutes', label: 'Late after start', max: 240 },
  { field: 'undertimeGraceMinutes', label: 'Undertime before end', max: 240 },
  { field: 'clockOutWindowMinutes', label: 'Clock-out closes after end', max: 720 },
];

// The example under the attendance rules: a 06:00–14:00 shift, in minutes past midnight.
const EXAMPLE_START = 6 * 60;
const EXAMPLE_END = 14 * 60;
const DAY = 24 * 60;
/** Minutes past midnight → "05:00" (wrapping past midnight either way). */
const clockTime = (minutes) => {
  const m = (((minutes || 0) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/**
 * `baseLeaveCredits`, `workingDayThresholdPerPeriod` and `licenseExpiryWarningDays` are policy
 * settings — a Regular employee's yearly leave accrual, the max working days allowed in one
 * schedule period before the Employee Form's shift summary panel flags someone as overtime, and how
 * many days before a PRC license expires it's flagged "Expires soon". The four attendance rules
 * (ATTENDANCE_FIELDS) apply to every shift time range. The fields are a local draft, committed
 * only on Save, so a value mid-edit never takes effect just from typing. Laid out as a grid of
 * cards, with the Save bar staying at the bottom of the window.
 */
function PolicyForm({ saved, canEdit }) {
  const [draft, setDraft] = useState(saved);
  const save = useAsyncAction();
  const fieldErrors = getFieldErrors(save.error);
  const dirty =
    draft.baseLeaveCredits !== saved.baseLeaveCredits ||
    draft.workingDayThresholdPerPeriod !== saved.workingDayThresholdPerPeriod ||
    draft.licenseExpiryWarningDays !== saved.licenseExpiryWarningDays ||
    ATTENDANCE_FIELDS.some(({ field }) => draft[field] !== saved[field]) ||
    draft.attendanceSnackbarSeconds !== saved.attendanceSnackbarSeconds;

  return (
    <div className={layout.page}>
      <div className={layout.grid3}>
      <div className={layout.card}>
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            Leave credit policy
          </Text>
          <Text size="xs" c="dimmed">
            How many paid leave credits a Regular employee accrues per year. Shown as a hint on the employee
            form; Probationary employees (under {' '}
            <Text component="span" size="xs" fw={600}>
              6 months
            </Text>{' '}
            since hire) don&apos;t accrue yet.
          </Text>
          <NumberInput
            aria-label="Base annual leave credits"
            variant="filled"
            min={0}
            step={0.5}
            decimalScale={1}
            w={140}
            mt={4}
            value={draft.baseLeaveCredits}
            error={fieldErrors.baseLeaveCredits}
            disabled={!canEdit}
            onChange={(value) => setDraft((d) => ({ ...d, baseLeaveCredits: Number(value) || 0 }))}
          />
        </Stack>
      </div>

      <div className={layout.card}>
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            Working day threshold
          </Text>
          <Text size="xs" c="dimmed">
            Max working days allowed in one schedule period before an employee&apos;s shift summary panel (on their
            edit page) flags them as overtime — weighted the same way a shift&apos;s value counts toward its
            total (a half-day is 0.5, a 16-hour duty is 2, etc.). Only evaluated for &quot;This period&quot; there,
            not the trailing-30-day or custom-range views.
          </Text>
          <NumberInput
            aria-label="Working day threshold, per period"
            variant="filled"
            min={0.5}
            step={0.5}
            decimalScale={1}
            w={140}
            mt={4}
            value={draft.workingDayThresholdPerPeriod}
            error={fieldErrors.workingDayThresholdPerPeriod}
            disabled={!canEdit}
            onChange={(value) => setDraft((d) => ({ ...d, workingDayThresholdPerPeriod: Number(value) || 0 }))}
            rightSection={<Text size="xs" c="dimmed" pr={4}>d</Text>}
            rightSectionWidth={36}
          />
        </Stack>
      </div>

      <div className={layout.card}>
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            PRC license reminder
          </Text>
          <Text size="xs" c="dimmed">
            How many days before a PRC license&apos;s validity ends it&apos;s flagged{' '}
            <Text component="span" size="xs" fw={600}>
              Expires soon
            </Text>{' '}
            — on the employee&apos;s page, the Employees list and the Home page&apos;s alerts.
          </Text>
          <NumberInput
            aria-label="Days before a PRC license expires to flag it"
            variant="filled"
            min={1}
            max={730}
            step={1}
            allowDecimal={false}
            w={140}
            mt={4}
            value={draft.licenseExpiryWarningDays}
            error={fieldErrors.licenseExpiryWarningDays}
            disabled={!canEdit}
            onChange={(value) => setDraft((d) => ({ ...d, licenseExpiryWarningDays: Number(value) || 0 }))}
            rightSection={
              <Text size="xs" c="dimmed" pr={4}>
                days
              </Text>
            }
            rightSectionWidth={44}
          />
        </Stack>
      </div>

      <div className={`${layout.card} ${layout.span2}`}>
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            Clock-in and clock-out
          </Text>
          <Text size="xs" c="dimmed">
            Applied to every shift time range when checking attendance. The two windows decide which of an
            employee&apos;s times a clock-in or clock-out belongs to, so shifts with close times don&apos;t get mixed
            up.
          </Text>
          <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs" mt={4}>
            {ATTENDANCE_FIELDS.map(({ field, label, max }) => (
              <NumberInput
                key={field}
                label={label}
                variant="filled"
                size="xs"
                min={0}
                max={max}
                step={5}
                allowDecimal={false}
                value={draft[field]}
                error={fieldErrors[field]}
                disabled={!canEdit}
                onChange={(value) => setDraft((d) => ({ ...d, [field]: Number(value) || 0 }))}
                rightSection={
                  <Text size="xs" c="dimmed" pr={4}>
                    min
                  </Text>
                }
                rightSectionWidth={36}
              />
            ))}
          </SimpleGrid>
          <Text size="xs" c="dimmed" mt={6}>
            For example, with a 06:00–14:00 shift: clock-ins count from{' '}
            <b>{clockTime(EXAMPLE_START - draft.clockInWindowMinutes)}</b>, late after{' '}
            <b>{clockTime(EXAMPLE_START + draft.lateGraceMinutes)}</b>, undertime before{' '}
            <b>{clockTime(EXAMPLE_END - draft.undertimeGraceMinutes)}</b>, and clock-outs count until{' '}
            <b>{clockTime(EXAMPLE_END + draft.clockOutWindowMinutes)}</b>.
          </Text>
        </Stack>
      </div>

      <div className={layout.card}>
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            Attendance snackbar
          </Text>
          <Text size="xs" c="dimmed">
            How long the &quot;… clocked in&quot; / &quot;… clocked out&quot; notice stays on screen when someone punches on
            a fingerprint device. It can also be closed sooner with its ×.
          </Text>
          <NumberInput
            aria-label="Seconds before the attendance snackbar closes"
            variant="filled"
            min={2}
            max={120}
            step={1}
            allowDecimal={false}
            w={140}
            mt={4}
            value={draft.attendanceSnackbarSeconds}
            error={fieldErrors.attendanceSnackbarSeconds}
            disabled={!canEdit}
            onChange={(value) => setDraft((d) => ({ ...d, attendanceSnackbarSeconds: Number(value) || 0 }))}
            rightSection={
              <Text size="xs" c="dimmed" pr={4}>
                sec
              </Text>
            }
            rightSectionWidth={40}
          />
        </Stack>
      </div>

      </div>

      {save.error && Object.keys(fieldErrors).length === 0 && (
        <Alert color="red" variant="light" radius="md" role="alert">
          Configuration not saved: {getErrorMessage(save.error)}
        </Alert>
      )}

      {canEdit && (
        <div className={layout.saveBar}>
          <Text size="xs" c={dirty ? 'orange' : 'dimmed'} fw={dirty ? 600 : 400}>
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </Text>
          <Button onClick={() => save.run(() => updatePolicySettings(draft))} disabled={!dirty} loading={save.pending}>
            Save configuration
          </Button>
        </div>
      )}
    </div>
  );
}
