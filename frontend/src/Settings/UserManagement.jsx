import { useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  PasswordInput,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import Modal from '../components/Modal';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { usePermissions } from '../Layout/PermissionsContext';
import { PASSWORD_HINT, USERNAME_PATTERN, passwordProblem } from '../constants/auth';
import { ADMIN_ROLE } from '../constants/roles';
import {
  createRole,
  deleteRole,
  renameRole,
  updateAccessMatrix,
  useAccessMatrix,
  useRoles,
} from '../hooks/useAccessControl';
import { useDepartments } from '../hooks/useDepartments';
import { createUser, deleteUser, updateUser, useUsers } from '../hooks/useUsers';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import FolderTabs from '../components/FolderTabs';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import { StatStrip } from '../EmployeeManagement/ManagerParts';
import { getInitials } from '../ScheduleTable/scheduleUtils';
import AccessMatrix from './AccessMatrix';
import DepartmentChecklist from './DepartmentChecklist';
import classes from './UserManagement.module.css';

/** The page's folder tabs: the accounts, and what each role may do. */
const TABS = [
  { key: 'users', label: 'Users' },
  { key: 'matrix', label: 'Access matrix' },
];

// Admin is always teal; every other role takes the next color in this list, by its place in the roles list.
const ROLE_PALETTE = ['violet', 'blue', 'orange', 'grape', 'cyan', 'pink', 'lime', 'indigo'];

/**
 * Users — its own top-level page, not nested under Settings: app accounts that can sign in and
 * use this app, distinct from Employees (Employee Management), who are the hospital staff being
 * scheduled, not people who sign in here. Each user has a username and password for the login page
 * (kept in memory as plain text — a demo-grade gate, not real security) plus a role. The "Users"
 * folder tab is the roster, a card per user under the page's numbers; the "Access matrix" tab (see AccessMatrix.jsx) is where what each role may do
 * is ticked. The email is optional. When editing a user, leaving the password blank keeps their current one.
 *
 * What the acting user can do here follows their own privileges for this page (Add user, the ✎
 * and ✕ buttons, and ticking the matrix). The last Admin can't be deleted or demoted, since
 * Admin is the one role that always has full access — without one, nobody could reach this page to
 * fix the matrix. You also can't delete the account you're signed in with.
 *
 * A user can also be limited to specific departments ("Limit to specific departments" in the user
 * form): they then only see — and can only view/add/edit/delete, per their role — the employees,
 * departments and schedules inside the departments ticked for them. Admins are never limited. See
 * permissions.js's allowedDepartmentIds.
 *
 * Users, roles, the access matrix and departments all come from the data layer (src/hooks/);
 * every change is an API call — passwords are only ever sent, never read back.
 *
 *   <UserManagement currentUserId={id} />
 */
export default function UserManagement({ currentUserId }) {
  const users = useUsers();
  const roles = useRoles();
  const accessMatrix = useAccessMatrix();
  const departments = useDepartments();

  return (
    <DataState
      state={combineResources(users, roles, accessMatrix, departments)}
      loadingLabel="Loading users…"
      errorTitle="Unable to load users."
      card
    >
      {() => (
        <UserManagementView
          users={users.data}
          currentUserId={currentUserId}
          departments={departments.data}
          roles={roles.data}
          accessMatrix={accessMatrix.data}
        />
      )}
    </DataState>
  );
}

function UserManagementView({ users, currentUserId, departments, roles, accessMatrix }) {
  const can = usePermissions('users');
  // New users start on the last role (the least privileged one is usually listed last); falls back
  // to Admin only if it's the sole role left.
  const defaultRole = roles[roles.length - 1] ?? ADMIN_ROLE;
  const roleColor = (r) => (r === ADMIN_ROLE ? 'teal' : ROLE_PALETTE[Math.max(0, roles.indexOf(r)) % ROLE_PALETTE.length]);
  const [tab, setTab] = useState('users');
  // The Access matrix holds its ticks as a draft until saved; this knows when there are some, so
  // leaving the tab can ask first instead of silently throwing them away.
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [leavingMatrix, setLeavingMatrix] = useState(false);
  const [editing, setEditing] = useState(null); // null | { id: null } (add) | { id } (edit)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Skip the password rules for this account (any password, just not blank). Never for an Admin.
  const [skipPasswordRules, setSkipPasswordRules] = useState(false);
  const [role, setRole] = useState(defaultRole);
  // Department limit: off = sees everything; on = only the ticked departments (and their subs).
  const [limited, setLimited] = useState(false);
  const [departmentIds, setDepartmentIds] = useState([]);
  // Whether they may unlock (and so change) past months' schedules. Admins always may.
  const [canUnlockPast, setCanUnlockPast] = useState(false);
  // Whether they may record a shift's missing punch by hand (with a reason). Admins always may.
  const [canFixAttendance, setCanFixAttendance] = useState(false);
  // Off = deactivated: they can't sign in (and are told to contact the system administrator).
  const [active, setActive] = useState(true);
  // Per-field messages — { name, email, username, password, role }; only failing fields are set.
  const [errors, setErrors] = useState({});
  // A save failure that isn't about one field (network, server error), shown above the buttons.
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  const clearError = (field) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  // Role changes keep everything that refers to a role by name in step — renaming moves its users
  // and its ticked privileges to the new name, deleting drops its privileges — all server-side
  // (see hooks/useAccessControl.js). Each returns a promise AccessMatrix awaits for its errors.
  // Active Admins: a deactivated one can't sign in to manage anything.
  const adminCount = users.filter((u) => u.role === ADMIN_ROLE && u.active !== false).length;
  const isLastAdmin = (user) => user.role === ADMIN_ROLE && user.active !== false && adminCount <= 1;
  const isSelf = (user) => user.id === currentUserId;
  const editingSelf = Boolean(editing?.id) && editing.id === currentUserId;

  const isDuplicateEmail = (value, ignoreId) =>
    users.some((u) => u.id !== ignoreId && u.email && u.email.toLowerCase() === value.toLowerCase());
  const isDuplicateUsername = (value, ignoreId) =>
    users.some((u) => u.id !== ignoreId && u.username?.toLowerCase() === value.toLowerCase());

  const openAdd = () => {
    setEditing({ id: null });
    setName('');
    setEmail('');
    setUsername('');
    setPassword('');
    setSkipPasswordRules(false);
    setRole(defaultRole);
    setLimited(false);
    setDepartmentIds([]);
    setCanUnlockPast(false);
    setCanFixAttendance(false);
    setActive(true);
    setErrors({});
    setFormError('');
  };

  const openEdit = (user) => {
    setEditing({ id: user.id });
    setName(user.name);
    setEmail(user.email ?? '');
    setUsername(user.username ?? '');
    setPassword('');
    setSkipPasswordRules(false);
    setRole(user.role);
    setLimited(Boolean(user.scope?.limited));
    // Drop ids of departments that have since been deleted.
    setDepartmentIds((user.scope?.departmentIds ?? []).filter((id) => departments.some((d) => d.id === id)));
    setCanUnlockPast(Boolean(user.canUnlockPastSchedules));
    setCanFixAttendance(Boolean(user.canFixAttendance));
    setActive(user.active !== false);
    setErrors({});
    setFormError('');
  };

  const closeModal = () => setEditing(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedUsername = username.trim();
    const existing = editing.id !== null ? users.find((u) => u.id === editing.id) : null;
    // A new user needs a password; when editing, blank means "keep the current one".
    const needsPassword = !existing || password !== '';

    const next = {};
    if (!trimmedName) next.name = 'Enter a name.';
    // Email is optional — only checked for duplicates when one is given.
    if (trimmedEmail && isDuplicateEmail(trimmedEmail, editing.id)) next.email = 'That email is already in use.';
    if (!trimmedUsername) next.username = 'Enter a username.';
    else if (!USERNAME_PATTERN.test(trimmedUsername)) next.username = 'Use letters, numbers, dots, dashes or underscores only.';
    else if (isDuplicateUsername(trimmedUsername, editing.id)) next.username = 'That username is already taken.';
    const skipRules = skipPasswordRules && role !== ADMIN_ROLE;
    const weakPassword = !needsPassword ? null : skipRules ? (password ? null : 'Enter a password.') : passwordProblem(password, trimmedUsername);
    if (weakPassword) next.password = weakPassword;
    if (existing && isLastAdmin(existing) && role !== ADMIN_ROLE) {
      next.role = 'This is the only Admin — make someone else an Admin before changing this role.';
    }
    const isLimited = limited && role !== ADMIN_ROLE; // Admins are never limited
    if (isLimited && departmentIds.length === 0) next.departments = 'Choose at least one department.';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }

    const fields = {
      name: trimmedName,
      email: trimmedEmail,
      username: trimmedUsername,
      role,
      scope: { limited: isLimited, departmentIds: isLimited ? departmentIds : [] },
      canUnlockPastSchedules: role !== ADMIN_ROLE && canUnlockPast,
      canFixAttendance: role !== ADMIN_ROLE && canFixAttendance,
      active,
      skipPasswordRules: skipRules,
    };
    // The checks above are instant feedback; the API re-validates and may still reject (e.g. a
    // username someone else took meanwhile) — its field messages land on the same inputs.
    setSaving(true);
    setFormError('');
    try {
      if (!existing) await createUser({ ...fields, password });
      else await updateUser(editing.id, { ...fields, password }); // blank password = keep current
      setEditing(null);
    } catch (error) {
      const serverFields = getFieldErrors(error);
      setErrors(serverFields);
      if (Object.keys(serverFields).length === 0) setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    const target = deleting;
    setDeleting(null);
    setDeleteError('');
    try {
      await deleteUser(target.id);
    } catch (error) {
      setDeleteError(`Unable to delete ${target.name}: ${getErrorMessage(error)}`);
    }
  };

  const limitedCount = (user) => user.scope.departmentIds.filter((id) => departments.some((d) => d.id === id)).length;
  const activeUsers = users.filter((u) => u.active !== false);
  const stats = [
    { label: 'Users', value: users.length, note: 'can be signed in with', color: 'var(--mantine-color-blue-6)' },
    { label: 'Active', value: activeUsers.length, note: users.length > activeUsers.length ? `${users.length - activeUsers.length} deactivated` : 'none deactivated', color: 'var(--mantine-color-teal-6)' },
    { label: 'Admins', value: users.filter((u) => u.role === ADMIN_ROLE).length, note: 'full access', color: 'var(--mantine-color-grape-6)' },
    { label: 'Roles', value: roles.length, note: 'set in the Access matrix', color: 'var(--mantine-color-orange-6)' },
    {
      label: 'Limited',
      value: users.filter((u) => u.scope?.limited && u.role !== ADMIN_ROLE).length,
      note: 'to specific departments',
      color: 'var(--mantine-color-cyan-6)',
    },
  ];

  const deleteTooltip = (user) => {
    if (isSelf(user)) return "Can't delete the account you're signed in with";
    if (isLastAdmin(user)) return "Can't delete the only Admin";
    return `Delete ${user.name}`;
  };

  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.header}>
        <div className={classes.toolbar}>
          <div>
            <Title order={2} className={classes.title}>
              Users
            </Title>
            <Text size="sm" c="dimmed" mt={2}>
              {tab === 'users' ? 'Who can sign in and use this app.' : 'What each role is allowed to do, page by page.'}
            </Text>
          </div>
          {tab === 'users' && can.add && (
            <Button leftSection={<PlusIcon width={14} height={14} />} onClick={openAdd} className={classes.toolbarAction}>
              Add user
            </Button>
          )}
        </div>
        <FolderTabs
          id="users"
          label="Users"
          tabs={TABS}
          value={tab}
          onChange={(value) => {
            if (tab === 'matrix' && value !== 'matrix' && matrixDirty) setLeavingMatrix(true);
            else setTab(value);
          }}
        />
      </div>

      <div role="tabpanel" id={`users-panel-${tab}`} aria-labelledby={`users-tab-${tab}`} className={classes.body}>
        {tab === 'matrix' ? (
          <AccessMatrix
            roles={roles}
            matrix={accessMatrix}
            onChange={updateAccessMatrix}
            usageCount={(r) => users.filter((u) => u.role === r).length}
            onAddRole={createRole}
            onRenameRole={renameRole}
            onDeleteRole={deleteRole}
            onDirtyChange={setMatrixDirty}
            canEdit={can.edit}
            canAdd={can.add}
            canDelete={can.delete}
          />
        ) : (
          <div className={layout.page}>
            <StatStrip stats={stats} />
            {deleteError && (
              <Alert color="red" variant="light" radius="md" withCloseButton onClose={() => setDeleteError('')} role="alert">
                {deleteError}
              </Alert>
            )}
            {users.length === 0 ? (
              <div className={layout.empty}>Nothing here yet.</div>
            ) : (
              <div className={layout.grid}>
                {users.map((user) => {
                  const color = roleColor(user.role);
                  return (
                    <div
                      key={user.id}
                      className={layout.card}
                      data-accent
                      data-inactive={user.active === false || undefined}
                      style={{ '--accent': `var(--mantine-color-${user.active === false ? 'gray' : color}-6)` }}
                    >
                      <div className={layout.cardHead}>
                        <div className={classes.person}>
                          <div className={classes.avatar} style={{ '--avatar-color': `var(--mantine-color-${color}-6)` }}>
                            {getInitials(user.name)}
                          </div>
                          <div className={classes.info}>
                            <Text fw={700} truncate>
                              {user.name}
                              {isSelf(user) && (
                                <Text span size="xs" c="dimmed" fw={400}>
                                  {' '}
                                  (you)
                                </Text>
                              )}
                            </Text>
                            <Text size="xs" c="dimmed" truncate>
                              @{user.username}
                            </Text>
                          </div>
                        </div>
                        <Group gap={2} wrap="nowrap" className={layout.cardActions}>
                          {can.edit && (
                            <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${user.name}`} onClick={() => openEdit(user)}>
                              ✎
                            </ActionIcon>
                          )}
                          {can.delete && (
                            <Tooltip label={deleteTooltip(user)} position="left" withArrow>
                              <ActionIcon
                                variant="subtle"
                                color="red"
                                aria-label={`Delete ${user.name}`}
                                disabled={isLastAdmin(user) || isSelf(user)}
                                data-disabled={isLastAdmin(user) || isSelf(user) || undefined}
                                onClick={() => setDeleting(user)}
                              >
                                ✕
                              </ActionIcon>
                            </Tooltip>
                          )}
                        </Group>
                      </div>
                      <Text size="xs" c="dimmed" truncate>
                        {user.email || 'No email'}
                      </Text>
                      <div className={classes.tags}>
                        <Badge variant="light" color={color} size="sm" radius="sm" tt="none">
                          {user.role}
                        </Badge>
                        {user.scope?.limited && user.role !== ADMIN_ROLE && (
                          <Tooltip
                            withArrow
                            multiline
                            maw={260}
                            label={`Only: ${user.scope.departmentIds
                              .map((id) => departments.find((d) => d.id === id)?.name)
                              .filter(Boolean)
                              .join(', ') || 'no departments'}`}
                          >
                            <Badge variant="outline" color="gray" size="sm" radius="sm" tt="none">
                              Limited · {limitedCount(user)} {limitedCount(user) === 1 ? 'department' : 'departments'}
                            </Badge>
                          </Tooltip>
                        )}
                        {user.active === false && (
                          <Tooltip withArrow label="Can't sign in until reactivated">
                            <Badge variant="outline" color="red" size="sm" radius="sm" tt="none">
                              Deactivated
                            </Badge>
                          </Tooltip>
                        )}
                        {user.canFixAttendance && user.role !== ADMIN_ROLE && (
                          <Tooltip withArrow label="Can record a shift's missing clock-in or clock-out by hand">
                            <Badge variant="outline" color="teal" size="sm" radius="sm" tt="none">
                              Fixes attendance
                            </Badge>
                          </Tooltip>
                        )}
                        {user.canUnlockPastSchedules && user.role !== ADMIN_ROLE && (
                          <Tooltip withArrow label="Can unlock and edit past months' schedules">
                            <Badge variant="outline" color="orange" size="sm" radius="sm" tt="none">
                              Unlocks past
                            </Badge>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        opened={editing !== null}
        onClose={closeModal}
        title={<Text fw={600}>{editing?.id === null ? 'Add user' : 'Edit user'}</Text>}
        centered
        radius="lg"
      >
        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label="Name"
              variant="filled"
              data-autofocus
              value={name}
              error={errors.name}
              onChange={(e) => {
                setName(e.currentTarget.value);
                clearError('name');
              }}
            />
            <TextInput
              label="Email (optional)"
              type="email"
              variant="filled"
              value={email}
              error={errors.email}
              onChange={(e) => {
                setEmail(e.currentTarget.value);
                clearError('email');
              }}
            />
            <TextInput
              label="Username"
              description="What they type on the login page."
              variant="filled"
              autoComplete="off"
              value={username}
              error={errors.username}
              onChange={(e) => {
                setUsername(e.currentTarget.value);
                clearError('username');
              }}
            />
            <PasswordInput
              label="Password"
              description={
                editing?.id === null
                  ? skipPasswordRules && role !== ADMIN_ROLE
                    ? 'Any password (no requirements).'
                    : PASSWORD_HINT
                  : skipPasswordRules && role !== ADMIN_ROLE
                    ? 'Leave blank to keep the current password. A new one can be anything.'
                    : `Leave blank to keep the current password. New passwords: ${PASSWORD_HINT.toLowerCase()}`
              }
              variant="filled"
              autoComplete="new-password"
              value={password}
              error={errors.password}
              onChange={(e) => {
                setPassword(e.currentTarget.value);
                clearError('password');
              }}
            />
            {/* Admins always need a password that meets the rules, so for them it's shown off and fixed. */}
            <Checkbox
              label="No password requirements"
              description={
                role === ADMIN_ROLE
                  ? 'Admin accounts must meet the password requirements.'
                  : 'Any password will do (just not blank) — skips the length, letter-and-number and username rules.'
              }
              checked={role !== ADMIN_ROLE && skipPasswordRules}
              disabled={role === ADMIN_ROLE}
              onChange={(e) => {
                setSkipPasswordRules(e.currentTarget.checked);
                clearError('password');
              }}
            />
            <Select
              label="Role"
              description="What this role can do is set in the Access matrix tab."
              variant="filled"
              data={roles}
              value={role}
              error={errors.role}
              onChange={(value) => {
                setRole(value ?? defaultRole);
                clearError('role');
              }}
              allowDeselect={false}
            />

            {/* Admins always see everything, so there's nothing to limit for them. */}
            {role !== ADMIN_ROLE && (
              <Stack gap="xs">
                <Switch
                  label="Limit to specific departments"
                  description="Only the employees, departments and schedules in the departments you tick — what they can do there still follows their role."
                  checked={limited}
                  onChange={(e) => {
                    setLimited(e.currentTarget.checked);
                    clearError('departments');
                  }}
                />
                {limited && (
                  <DepartmentChecklist
                    departments={departments}
                    value={departmentIds}
                    onChange={(ids) => {
                      setDepartmentIds(ids);
                      clearError('departments');
                    }}
                    error={errors.departments}
                  />
                )}
              </Stack>
            )}

            {/* Admins can always unlock past schedules, so for them it's shown ticked and fixed. */}
            <Checkbox
              label="Can unlock past schedules"
              description={
                role === ADMIN_ROLE
                  ? 'Admins can always unlock and edit past months’ schedules.'
                  : 'Lets them unlock and edit (or delete) schedules of past months, which are otherwise locked to protect records. They still need the Schedule Edit privilege from their role. Creating a schedule for a past month stays Admin-only.'
              }
              checked={role === ADMIN_ROLE || canUnlockPast}
              disabled={role === ADMIN_ROLE}
              onChange={(e) => setCanUnlockPast(e.currentTarget.checked)}
            />

            {/* Admins can always fix attendance, so for them it's shown ticked and fixed too. */}
            <Checkbox
              label="Can fix attendance"
              description={
                role === ADMIN_ROLE
                  ? 'Admins can always record a missing clock-in or clock-out.'
                  : "Lets them record a shift's missing clock-in or clock-out on an employee's Attendance & shifts tab — taking a punch made past the allowed window, or adding one — always with a reason. They still need to be able to view attendance."
              }
              checked={role === ADMIN_ROLE || canFixAttendance}
              disabled={role === ADMIN_ROLE}
              onChange={(e) => setCanFixAttendance(e.currentTarget.checked)}
            />

            {/* You can't switch off your own account (you'd be signed out mid-edit, with no way back in). */}
            <Switch
              label="Active"
              description={
                editingSelf
                  ? "You can't deactivate the account you're signed in with."
                  : active
                    ? 'Can sign in. Turn off to deactivate the account.'
                    : 'Deactivated: signing in shows "User deactivated. Please contact the system administrator."'
              }
              color="teal"
              checked={active}
              disabled={editingSelf}
              error={errors.active}
              onChange={(e) => {
                setActive(e.currentTarget.checked);
                clearError('active');
              }}
            />
          </Stack>
          {formError && (
            <Alert color="red" variant="light" radius="md" mt="md" role="alert">
              {formError}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs" mt="md">
            <Button variant="default" onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save
            </Button>
          </Group>
        </form>
      </Modal>

      <Modal
        opened={leavingMatrix}
        onClose={() => setLeavingMatrix(false)}
        title={<Text fw={600}>Discard unsaved changes?</Text>}
        centered
        radius="lg"
        size="sm"
      >
        <Text size="sm" c="dimmed" mb="md">
          You ticked privileges in the Access matrix but haven&apos;t saved them. Leaving now throws those changes away.
        </Text>
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={() => setLeavingMatrix(false)}>
            Keep editing
          </Button>
          <Button
            color="red"
            onClick={() => {
              setLeavingMatrix(false);
              setTab('users');
            }}
          >
            Discard
          </Button>
        </Group>
      </Modal>

      <ConfirmDeleteModal
        opened={deleting !== null}
        title={`Delete ${deleting?.name ?? ''}?`}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Paper>
  );
}
