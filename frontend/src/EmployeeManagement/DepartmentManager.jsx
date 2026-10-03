import { useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { useDepartmentScope } from '../Layout/PermissionsContext';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { tallyByStatus } from './employeeUtils';
import classes from './DepartmentManager.module.css';

/**
 * A proportion bar plus one count pill per status — e.g. "18 Active, 2 Maternity Leave" instead
 * of a single opaque headcount — so a department's number answers "who", not just "how many".
 * Reused for both a main department's rolled-up total and a sub-department's own headcount.
 */
function StatusBreakdown({ employees, statuses }) {
  const tally = tallyByStatus(employees, statuses);

  if (tally.length === 0) {
    return (
      <Text size="xs" c="dimmed">
        No employees assigned yet.
      </Text>
    );
  }

  return (
    <Stack gap={6}>
      <div className={classes.statusBar}>
        {tally.map((entry) => (
          <div
            key={entry.name}
            className={classes.statusSegment}
            style={{ flexGrow: entry.count, backgroundColor: `var(--mantine-color-${entry.color}-5)` }}
            title={`${entry.name}: ${entry.count}`}
          />
        ))}
      </div>
      <div className={classes.statusLegend}>
        {tally.map((entry) => (
          <div key={entry.name} className={classes.statusPill} style={{ '--pill-color': `var(--mantine-color-${entry.color}-6)` }}>
            <span className={classes.statusDot} />
            <Text size="xs" c="dimmed">
              {entry.name}
            </Text>
            <Text size="xs" fw={700}>
              {entry.count}
            </Text>
          </div>
        ))}
      </div>
    </Stack>
  );
}

/**
 * Departments, with one optional level of sub-departments underneath each —
 * e.g. "Nursing" split into "ICU" / "ER" / "Ward" — so a schedule or shift
 * code can target as broad or as specific a team as needed. A sub-department
 * is a full department everywhere else in the app (positions, the employee
 * form, the schedule and shift-code pickers); it just also remembers its
 * parent, and can't itself have sub-departments (one level deep only).
 *
 * Every add, edit and delete happens in its own dialog rather than inline.
 * A main department's headcount and status breakdown roll up its sub-departments' employees
 * too (an employee assigned directly to ICU still counts toward Nursing's total) — a
 * sub-department's own card shows just its own, labeled "assigned" rather than "employees" so
 * the two numbers aren't mistaken for being counted separately. A main department also can't be
 * deleted while it still has sub-departments (remove those first).
 */
export default function DepartmentManager({
  departments,
  employees = [],
  statuses = [],
  onAdd,
  onSave,
  onRemove,
  allowAdd = true,
  allowEdit = true,
  allowDelete = true,
}) {
  // A user limited to certain departments (Users page) only sees those — plus the parent of an
  // in-scope sub-department, shown as read-only context (no actions, and its own headcount hidden).
  // They can't create top-level departments, nest into one outside their scope, or turn a
  // sub-department into a main one (it would drop out of reach).
  const scope = useDepartmentScope();
  const mainDepartments = departments.filter(
    (d) => !d.parentId && (scope.allows(d.id) || departments.some((c) => c.parentId === d.id && scope.allows(c.id)))
  );
  const subsOf = (id) => departments.filter((d) => d.parentId === id && scope.allows(d.id));
  const directEmployeesOf = (id) => employees.filter((e) => e.departmentId === id);

  const [editing, setEditing] = useState(null); // null | { id: null } (add) | { id } (edit)
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  // onAdd / onSave / onRemove are API calls (promises) — these track them.
  const save = useAsyncAction();
  const remove = useAsyncAction();

  const isDuplicate = (value, ignoreId) =>
    departments.some((d) => d.id !== ignoreId && d.name.toLowerCase() === value.toLowerCase());

  const openAdd = (defaultParentId = '') => {
    setEditing({ id: null });
    setName('');
    setParentId(defaultParentId);
    setError('');
  };

  const openEdit = (department) => {
    setEditing({ id: department.id });
    setName(department.name);
    setParentId(department.parentId ?? '');
    setError('');
  };

  const closeModal = () => setEditing(null);

  const hasChildren = editing?.id ? subsOf(editing.id).length > 0 : false;
  const parentOptions = mainDepartments
    .filter((d) => d.id !== editing?.id && scope.allows(d.id))
    .map((d) => ({ value: d.id, label: d.name }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a department name.');
      return;
    }
    if (isDuplicate(trimmed, editing.id)) {
      setError('That name is already in the list.');
      return;
    }
    const hadParent = editing.id !== null && Boolean(departments.find((d) => d.id === editing.id)?.parentId);
    if (scope.limited && !parentId && (editing.id === null || hadParent)) {
      setError('Choose a parent department.');
      return;
    }
    const failure = await save.run(() => (editing.id === null ? onAdd(trimmed, parentId) : onSave(editing.id, trimmed, parentId)));
    if (failure) setError(getSingleFieldError(failure, 'name'));
    else setEditing(null);
  };

  const renderActions = (department, { showAddSub, canDelete, deleteTooltip }) =>
    !scope.allows(department.id) ? null : (
    <Group gap={2} wrap="nowrap" className={classes.deptActions}>
      {showAddSub && allowAdd && (
        <Tooltip label="Add sub-department" position="left" withArrow>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={`Add a sub-department under ${department.name}`}
            onClick={() => openAdd(department.id)}
          >
            <PlusIcon width={14} height={14} />
          </ActionIcon>
        </Tooltip>
      )}
      {allowEdit && (
        <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${department.name}`} onClick={() => openEdit(department)}>
          ✎
        </ActionIcon>
      )}
      {allowDelete && (
        <Tooltip label={deleteTooltip} position="left" withArrow disabled={canDelete}>
          <ActionIcon
            variant="subtle"
            color="red"
            disabled={!canDelete}
            aria-label={`Delete ${department.name}`}
            onClick={() => setDeleting(department)}
          >
            ✕
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  );

  const renderSub = (sub) => {
    const direct = directEmployeesOf(sub.id);
    const canDelete = direct.length === 0;
    const deleteTooltip = direct.length > 0 ? 'Reassign these employees first' : `Delete ${sub.name}`;

    return (
      <div key={sub.id} className={classes.subCard}>
        <div className={classes.subHead}>
          <Text size="sm" fw={600} truncate>
            {sub.name}
          </Text>
          <Group gap={8} wrap="nowrap" align="center">
            <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
              {direct.length} assigned
            </Badge>
            {renderActions(sub, { showAddSub: false, canDelete, deleteTooltip })}
          </Group>
        </div>
        <StatusBreakdown employees={direct} statuses={statuses} />
      </div>
    );
  };

  const renderMain = (main) => {
    const children = subsOf(main.id);
    const direct = scope.allows(main.id) ? directEmployeesOf(main.id) : [];
    const rolledUp = children.length === 0 ? direct : [...direct, ...children.flatMap((c) => directEmployeesOf(c.id))];
    const canDelete = direct.length === 0 && children.length === 0;
    const deleteTooltip =
      direct.length > 0 ? 'Reassign these employees first' : children.length > 0 ? "Remove its sub-departments first" : `Delete ${main.name}`;

    return (
      <div key={main.id} className={classes.deptCard}>
        <div className={classes.deptHead}>
          <div>
            <Text fw={700} size="sm">
              {main.name}
            </Text>
            {children.length > 0 && (
              <Text size="xs" c="dimmed">
                {children.length} sub-department{children.length === 1 ? '' : 's'} · counted in the total below
              </Text>
            )}
          </div>
          <Group gap={8} wrap="nowrap" align="center">
            <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
              {rolledUp.length} {rolledUp.length === 1 ? 'employee' : 'employees'}
            </Badge>
            {renderActions(main, { showAddSub: true, canDelete, deleteTooltip })}
          </Group>
        </div>

        <StatusBreakdown employees={rolledUp} statuses={statuses} />

        {children.length > 0 && <div className={classes.subList}>{children.map(renderSub)}</div>}
      </div>
    );
  };

  return (
    <Stack gap="md" className={classes.wrap}>
      {remove.error && (
        <Alert color="red" variant="light" radius="md" withCloseButton onClose={remove.reset} role="alert">
          Unable to delete: {getErrorMessage(remove.error)}
        </Alert>
      )}
      <div className={classes.header}>
        <Text size="xs" c="dimmed" className={classes.headerText}>
          Used to group the schedule and shift codes. Split one into sub-departments (e.g. Nursing → ICU, ER, Ward)
          for finer-grained scheduling — a sub-department works everywhere a department does.
        </Text>

        {allowAdd && !scope.limited && (
          <Button
            leftSection={<PlusIcon width={14} height={14} />}
            variant="light"
            onClick={() => openAdd()}
            className={classes.headerAction}
          >
            Add department
          </Button>
        )}
      </div>

      {mainDepartments.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nothing here yet.
        </Text>
      ) : (
        <Stack gap="md">{mainDepartments.map(renderMain)}</Stack>
      )}

      <Modal
        opened={editing !== null}
        onClose={closeModal}
        title={<Text fw={600}>{editing?.id === null ? 'Add department' : 'Edit department'}</Text>}
        centered
        radius="lg"
      >
        <form onSubmit={handleSubmit}>
          <Stack gap="sm">
            <TextInput
              label="Name"
              variant="filled"
              data-autofocus
              value={name}
              error={error || undefined}
              onChange={(e) => {
                setName(e.currentTarget.value);
                if (error) setError('');
              }}
            />
            <Select
              label="Parent department"
              description={
                hasChildren ? "Can't nest this — it has its own sub-departments." : 'Leave empty for a main department.'
              }
              placeholder="None (main department)"
              variant="filled"
              data={parentOptions}
              value={parentId || null}
              onChange={(value) => setParentId(value ?? '')}
              disabled={hasChildren}
              clearable={!scope.limited}
            />
          </Stack>
          <Group justify="flex-end" gap="xs" mt="md">
            <Button variant="default" onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" loading={save.pending}>
              Save
            </Button>
          </Group>
        </form>
      </Modal>

      <ConfirmDeleteModal
        opened={deleting !== null}
        title={`Delete ${deleting?.name ?? ''}?`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          remove.run(() => onRemove(deleting.id));
          setDeleting(null);
        }}
      />
    </Stack>
  );
}
