import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ActionIcon, Alert, Badge, Button, Group, Loader, Paper, Text, Title } from '@mantine/core';
import { Suspense, lazy, useEffect, useState } from 'react';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { deleteEmployee, updateEmployee, useEmployee, useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { useSalaryClassifications } from '../hooks/useSalaryClassifications';
import { useShifts } from '../hooks/useSchedules';
import { usePolicySettings } from '../hooks/useSettings';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { useStatuses } from '../hooks/useStatuses';
import useAsyncAction from '../hooks/useAsyncAction';
import { useDepartmentScope, usePermissions } from '../Layout/PermissionsContext';
import { getErrorMessage } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import EmployeeForm from './EmployeeForm';
import classes from './EmployeeDetail.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';
import FolderTabs from '../components/FolderTabs';

// The charts are only loaded once the Attendance tab is opened.
const EmployeeAttendance = lazy(() => import('./EmployeeAttendance'));

const tabIcon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const InfoIcon = () => (
  <svg {...tabIcon}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="11" r="2" />
    <path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M15 10h3M15 13h3" />
  </svg>
);
const ClockIcon = () => (
  <svg {...tabIcon}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

/** Going back to the list from here brings its search, filters and page back (see EmployeeList.jsx). */
const BACK_TO_LIST = { restoreList: true };

/** The employee page's folder tabs: the record itself, and their attendance and shifts. */
const TABS = [
  { key: 'info', label: 'Basic info', icon: <InfoIcon /> },
  { key: 'attendance', label: 'Attendance & shifts', icon: <ClockIcon /> },
];

const ArrowLeftIcon = (props) => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
       strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);

/**
 * One employee, at /employees/:employeeId — editing and deleting both happen here. The Employees
 * list (EmployeeList) only adds new employees and links rows to this page.
 *
 * The employee is fetched by id (GET /employees/:id); the form also needs the lists it picks from,
 * the leave policy, the shifts behind its leave-credit history and Attendance & shifts tab, and the roster
 * for its duplicate-ID check. Everything loads through the data layer, then:
 *
 *   <Route path="/employees/:employeeId" element={<EmployeeDetail />} />
 */
export default function EmployeeDetail() {
  const { employeeId } = useParams();
  const employee = useEmployee(employeeId);
  const departments = useDepartments();
  const positions = usePositions();
  const salaryClassifications = useSalaryClassifications();
  const statuses = useStatuses();
  const policy = usePolicySettings();
  const shifts = useShifts();
  const shiftCodes = useShiftCodes();
  const directory = useEmployeeDirectory();

  return (
    <DataState
      state={combineResources(employee, departments, positions, salaryClassifications, statuses, policy, shifts, shiftCodes, directory)}
      loadingLabel="Loading employee…"
      errorTitle="Unable to load this employee."
      card
    >
      {() => (
        <EmployeeDetailView
          employee={employee.data}
          departments={departments.data}
          positions={positions.data}
          salaryClassifications={salaryClassifications.data}
          statuses={statuses.data}
          policy={policy.data}
          shifts={shifts.data}
          shiftCodes={shiftCodes.data}
          employees={directory.data}
        />
      )}
    </DataState>
  );
}

function EmployeeDetailView({ employee, departments, positions, salaryClassifications, statuses, policy, shifts, shiftCodes, employees }) {
  const navigate = useNavigate();
  // Employees privileges (Users > Access matrix): without Edit the form is read-only, without
  // Delete there's no Delete button.
  const can = usePermissions('employees');
  // The Attendance & shifts tab has its own privilege (Users > Access matrix > Attendance & shifts).
  const canSeeAttendance = usePermissions('attendance').view;
  const scope = useDepartmentScope();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // The Basic info form has edits not saved yet (shown as "Pending save" by the name).
  const [formDirty, setFormDirty] = useState(false);
  const remove = useAsyncAction();

  // Saving keeps this page open. Once the saved record has reloaded, the form starts over from it
  // (a new key), so its next save compares against — and only uploads what's new since — what's
  // now saved. `staleEmployee` is the record from before the save, until a fresher one arrives.
  const [formKey, setFormKey] = useState(0);
  const [staleEmployee, setStaleEmployee] = useState(null);
  const [seenEmployee, setSeenEmployee] = useState(employee);
  if (employee !== seenEmployee) {
    setSeenEmployee(employee);
    if (staleEmployee && employee !== staleEmployee) {
      setStaleEmployee(null);
      setFormKey((key) => key + 1);
    }
  }

  // A short confirmation in the form's Save bar ("Changes saved.", or "Employee added." when
  // arriving from Add employee), cleared after a few seconds.
  const location = useLocation();
  const [notice, setNotice] = useState(location.state?.notice ?? '');
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  // Shown once: a reload of this page shouldn't say "Employee added." again.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.state, location.pathname, location.search, navigate]);

  // Opened from a schedule (its address in `state.from`): Back and Cancel return there instead of to
  // the employee list. Kept from arrival, since switching tabs changes the address.
  const [backTo] = useState(() => location.state?.from ?? null);
  const goBack = () => (backTo ? navigate(backTo) : navigate('/employees', { state: BACK_TO_LIST }));

  // The open tab lives in the address (?tab=attendance), so a reload or a shared link keeps it;
  // switching replaces the entry rather than adding one for Back to step through.
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = canSeeAttendance && searchParams.get('tab') === 'attendance' ? 'attendance' : 'info';
  const openTab = (key) =>
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        if (key === 'info') next.delete('tab');
        else next.set('tab', key);
        return next;
      },
      { replace: true }
    );

  // A user limited to certain departments (Users page) can only open employees inside them — even
  // by typing the URL. They're also only offered those departments on the form (no transferring
  // someone out of reach).
  if (employee && !scope.allows(employee.departmentId)) {
    return (
      <Paper withBorder radius="lg" shadow="xs" p="xl" className={classes.notFound}>
        <Text fw={600}>You don&apos;t have access to this employee</Text>
        <Text size="sm" c="dimmed" mb="md">
          They belong to a department you&apos;re not set up to work with.
        </Text>
        <Button component={Link} to="/employees" variant="light">
          Back to employees
        </Button>
      </Paper>
    );
  }

  if (!employee) {
    return (
      <Paper withBorder radius="lg" shadow="xs" p="xl" className={classes.notFound}>
        <Text fw={600}>Employee not found</Text>
        <Text size="sm" c="dimmed" mb="md">
          It may have already been deleted.
        </Text>
        <Button component={Link} to="/employees" variant="light">
          Back to employees
        </Button>
      </Paper>
    );
  }

  // Rejections propagate to EmployeeForm, which shows them on the form. The page stays open.
  const handleSave = async (updated) => {
    setNotice('');
    setStaleEmployee(employee);
    try {
      await updateEmployee(employee.id, updated);
    } catch (error) {
      setStaleEmployee(null);
      throw error;
    }
    setNotice('Changes saved.');
  };

  const handleDelete = async () => {
    setConfirmingDelete(false);
    const failure = await remove.run(() => deleteEmployee(employee.id));
    if (!failure) navigate('/employees', { state: BACK_TO_LIST });
  };

  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.header}>
      <div className={classes.toolbar}>
        <Group gap="sm" wrap="nowrap" className={classes.identity}>
          <ActionIcon
            component={Link}
            to={backTo ?? '/employees'}
            state={backTo ? undefined : BACK_TO_LIST}
            variant="white"
            color="teal"
            aria-label={backTo ? 'Back to the schedule' : 'Back to employees'}
          >
            <ArrowLeftIcon />
          </ActionIcon>
          <EmployeeAvatar employee={employee} size={40} className={classes.avatar} />
          <div className={classes.nameBlock}>
            <Title order={2} className={classes.title}>
              {employee.name || 'Untitled'}
            </Title>
            <Group gap={6} wrap="nowrap" className={classes.metaRow}>
              <Text size="sm" className={classes.meta}>
                {employee.position || 'No position'} · {employee.idNo}
              </Text>
              {employee.status && (
                <Badge variant="white" size="sm" radius="sm" tt="none" className={classes.statusBadge}>
                  {employee.status}
                </Badge>
              )}
              {formDirty && (
                <Badge variant="white" color="orange" size="sm" radius="sm" tt="none" role="status">
                  Pending save
                </Badge>
              )}
            </Group>
          </div>
        </Group>

        {can.delete && (
          <Button
            variant="white"
            color="red"
            className={classes.deleteButton}
            loading={remove.pending}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete employee
          </Button>
        )}
      </div>

      {canSeeAttendance && <FolderTabs id="employee" label="Employee record" tabs={TABS} value={tab} onChange={openTab} />}
      </div>

      {remove.error && (
        <Alert color="red" variant="light" radius={0} withCloseButton onClose={remove.reset} role="alert">
          Unable to delete: {getErrorMessage(remove.error)}
        </Alert>
      )}

      <ConfirmDeleteModal
        opened={confirmingDelete}
        title={`Delete ${employee.name || 'this employee'}?`}
        description="This can't be undone. It also removes them from the schedule and deletes their biometric punches (a device can send those again: Settings › Biometric devices › Download data)."
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
      />

      {/* Basic info stays mounted while the other tab is open, so unsaved edits survive the switch. */}
      <div
        role="tabpanel"
        id="employee-panel-info"
        aria-labelledby="employee-tab-info"
        hidden={tab !== 'info'}
        className={classes.body}
      >
        <EmployeeForm
          key={formKey}
          onDirtyChange={setFormDirty}
          employee={employee}
          departments={scope.limited ? departments.filter((d) => scope.allows(d.id)) : departments}
          positions={positions}
          salaryClassifications={salaryClassifications}
          statuses={statuses}
          baseLeaveCredits={policy.baseLeaveCredits}
          shifts={shifts}
          shiftCodes={shiftCodes}
          licenseExpiryWarningDays={policy.licenseExpiryWarningDays}
          existingEmployees={employees}
          readOnly={!can.edit}
          notice={notice}
          onSave={handleSave}
          onCancel={goBack}
        />
      </div>

      {tab === 'attendance' && (
        <div role="tabpanel" id="employee-panel-attendance" aria-labelledby="employee-tab-attendance" className={classes.body}>
          <Suspense
            fallback={
              <Group justify="center" py="xl">
                <Loader size="sm" />
              </Group>
            }
          >
            <EmployeeAttendance employee={employee} shifts={shifts} shiftCodes={shiftCodes} policy={policy} />
          </Suspense>
        </div>
      )}
    </Paper>
  );
}
