import { useState } from 'react';
import { ActionIcon, Button, Group, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import { pillVars } from '../theme/status';
import { PageBody } from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { notify } from '../components/notify';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { useDepartmentScope } from '../Layout/PermissionsContext';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { tallyByStatus } from './employeeUtils';
import classes from './DepartmentManager.module.css';
import layout from './ManagerLayout.module.css';
import { StatStrip } from './ManagerParts';

/**
 * A proportion bar plus one count pill per status — e.g. "18 Active, 2 Maternity Leave" instead
 * of a single opaque headcount — so a department's number answers "who", not just "how many".
 * Reused for both a main department's rolled-up total and a sub-department's own headcount.
 */
function StatusBreakdown({ employees, statuses, compact = false }) {
  const tally = tallyByStatus(employees, statuses);

  if (tally.length === 0) {
    return (
      <Text size="xs" c="dimmed">
        No employees assigned yet.
      </Text>
    );
  }

  const bar = (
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
  );
  if (compact) {
    return (
      <Stack gap={4}>
        {bar}
        <Text size="xs" c="dimmed" truncate>
          {tally.map((entry) => `${entry.count} ${entry.name}`).join(' · ')}
        </Text>
      </Stack>
    );
  }

  return (
    <Stack gap={6}>
      {bar}
      <div className={classes.statusLegend}>
        {tally.map((entry) => (
          <div key={entry.name} className={classes.statusPill} style={pillVars(entry.color)}>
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
    else {
      setEditing(null);
      notify.success(`${`${trimmed}`} ${editing.id === null ? 'added' : 'saved'}`);
    }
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

  // A sub-department: a compact row inside its main department's card.
  const renderSub = (sub) => {
    const direct = directEmployeesOf(sub.id);
    const canDelete = direct.length === 0;
    const deleteTooltip = direct.length > 0 ? 'Reassign these employees first' : `Delete ${sub.name}`;

    return (
      <div key={sub.id} className={layout.row}>
        <div className={classes.subBody}>
          <Group justify="space-between" gap={8} wrap="nowrap">
            <Text size="sm" fw={600} truncate>
              {sub.name}
            </Text>
            <Text size="xs" c="dimmed" className={classes.subCount}>
              {direct.length} assigned
            </Text>
          </Group>
          <StatusBreakdown employees={direct} statuses={statuses} compact />
        </div>
        {renderActions(sub, { showAddSub: false, canDelete, deleteTooltip })}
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
      <div key={main.id} className={layout.card}>
        <div className={layout.cardHead}>
          <div className={layout.cardTitle}>
            <Text fw={700} truncate>
              {main.name}
            </Text>
            <Text size="xs" c="dimmed">
              {children.length > 0
                ? `${children.length} sub-department${children.length === 1 ? '' : 's'}`
                : 'No sub-departments'}
            </Text>
          </div>
          <div className={layout.cardActions}>{renderActions(main, { showAddSub: true, canDelete, deleteTooltip })}</div>
        </div>

        {scope.allows(main.id) && (
          <Group align="baseline" gap={6}>
            <span className={layout.bigNumber}>{rolledUp.length}</span>
            <Text size="sm" c="dimmed">
              {rolledUp.length === 1 ? 'employee' : 'employees'}
              {children.length > 0 && ', sub-departments included'}
            </Text>
          </Group>
        )}
        <StatusBreakdown employees={rolledUp} statuses={statuses} />

        {children.length > 0 && <div className={layout.rows}>{children.map(renderSub)}</div>}
      </div>
    );
  };

  // The strip of key numbers, over what this user may see.
  const visibleIds = new Set(departments.filter((d) => scope.allows(d.id)).map((d) => d.id));
  const inVisible = employees.filter((e) => visibleIds.has(e.departmentId));
  const subCount = departments.filter((d) => d.parentId && scope.allows(d.id)).length;
  const sizes = mainDepartments.map((main) => ({
    name: main.name,
    count: [main.id, ...subsOf(main.id).map((c) => c.id)].reduce((sum, id) => sum + directEmployeesOf(id).length, 0),
  }));
  const largest = sizes.reduce((best, d) => (d.count > (best?.count ?? -1) ? d : best), null);
  const stats = [
    { label: 'Departments', value: mainDepartments.length, note: `${subCount} sub-department${subCount === 1 ? '' : 's'}`, color: 'var(--mantine-color-blue-6)' },
    { label: 'Employees', value: inVisible.length, note: 'in these departments', color: 'var(--mantine-color-teal-6)' },
    ...(largest && largest.count > 0
      ? [{ label: 'Largest', value: largest.name, note: `${largest.count} employees`, color: 'var(--mantine-color-grape-6)' }]
      : []),
    ...(!scope.limited
      ? [{ label: 'Without a department', value: employees.filter((e) => !e.departmentId).length, note: 'e.g. trainees not yet placed', color: 'var(--mantine-color-orange-6)' }]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Departments"
        description="Used to group the schedule and shift codes. Split one into sub-departments (e.g. Nursing → ICU, ER, Ward) for finer-grained scheduling — a sub-department works everywhere a department does."
        actions={
          allowAdd &&
          !scope.limited && (
            <Button leftSection={<PlusIcon width={14} height={14} />} onClick={() => openAdd()}>
              Add department
            </Button>
          )
        }
        sticky
      />
      <PageBody className={layout.page}>

        <StatStrip stats={stats} />

        {mainDepartments.length === 0 ? (
          <div className={layout.empty}>Nothing here yet.</div>
        ) : (
          <div className={layout.columns}>{mainDepartments.map(renderMain)}</div>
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
            const { id, name } = deleting;
            setDeleting(null);
            remove.run(() => onRemove(id)).then((failure) =>
              failure ? notify.error(`Unable to delete ${name}: ${getErrorMessage(failure)}`) : notify.success(`${name} deleted`)
            );
          }}
        />
      </PageBody>
    </>
  );
}
