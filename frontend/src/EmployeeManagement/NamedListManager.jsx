import { useState } from 'react';
import { ActionIcon, Badge, Button, Checkbox, ColorSwatch, Group, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import { PageBody } from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { notify } from '../components/notify';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { STATUS_COLOR_PALETTE } from './employeeUtils';
import classes from './NamedListManager.module.css';
import layout from './ManagerLayout.module.css';
import { Meter, StatStrip } from './ManagerParts';

/**
 * A small add / rename / delete list for a simple `{ id, name }` collection —
 * used here for both Departments and Status, so the two behave identically.
 * Every add, edit and delete happens in its own dialog rather than inline, so
 * a change is always a deliberate, explicit action.
 *
 * `usageCount(item)` returns how many employees currently use that item; when
 * it's greater than 0 the delete button is disabled, so employees never end
 * up pointing at something that no longer exists.
 *
 * `singular`, e.g. "department", is used in button/dialog copy ("Add
 * department"). It defaults to `title` with a trailing "s" stripped, which
 * works for "Departments" but not a title that's already singular (like
 * "Status") — pass it explicitly in that case.
 *
 * Pass `withColor` for a list where each item also carries a `color` (a
 * Mantine color name) — Status uses this so its badges can be told apart at
 * a glance instead of all defaulting to the same gray. When set, `onAdd` and
 * `onRename` receive that color as their second argument.
 *
 * Pass `withSchedulingFlags` for a list where each item also carries
 * `includedInScheduling`, `assignablePositionDepartment` and `endsEmployment` (booleans)
 * — Status uses this so, e.g., a "Trainee" status can be excluded from the
 * schedule and left without a department/position, while "Active" stays
 * schedulable and assignable. When set, `onAdd` and `onRename` receive
 * `{ includedInScheduling, assignablePositionDepartment, endsEmployment }` as their last
 * argument (after `color`, if `withColor` is also set).
 *
 * Pass `protectedNames` (an array of item names) for entries that can never be
 * deleted, regardless of usage — e.g. Status's built-in "Active" and "Resigned",
 * which other logic in the app relies on always existing.
 */
export default function NamedListManager({
  title,
  description,
  items,
  singular,
  withColor = false,
  withSchedulingFlags = false,
  protectedNames = [],
  usageCount,
  onAdd,
  onRename,
  onRemove,
  allowAdd = true,
  allowEdit = true,
  allowDelete = true,
}) {
  const noun = singular ?? title.toLowerCase().replace(/s$/, '');

  const [editing, setEditing] = useState(null); // null | { id: null } (add) | { id } (edit)
  const [value, setValue] = useState('');
  const [color, setColor] = useState(STATUS_COLOR_PALETTE[0]);
  const [includedInScheduling, setIncludedInScheduling] = useState(true);
  const [assignablePositionDepartment, setAssignablePositionDepartment] = useState(true);
  const [endsEmployment, setEndsEmployment] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  // onAdd / onRename / onRemove are API calls (promises) — these track them.
  const save = useAsyncAction();
  const remove = useAsyncAction();

  const isDuplicate = (name, ignoreId) =>
    items.some((item) => item.id !== ignoreId && item.name.toLowerCase() === name.toLowerCase());

  const openAdd = () => {
    setEditing({ id: null });
    setValue('');
    setColor(STATUS_COLOR_PALETTE[items.length % STATUS_COLOR_PALETTE.length]);
    setIncludedInScheduling(true);
    setAssignablePositionDepartment(true);
    setEndsEmployment(false);
    setError('');
  };

  const openEdit = (item) => {
    setEditing({ id: item.id });
    setValue(item.name);
    setColor(item.color ?? STATUS_COLOR_PALETTE[0]);
    setIncludedInScheduling(item.includedInScheduling !== false);
    setAssignablePositionDepartment(item.assignablePositionDepartment !== false);
    setEndsEmployment(Boolean(item.endsEmployment));
    setError('');
  };

  const closeModal = () => setEditing(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const name = value.trim();
    if (!name) {
      setError(`Enter a ${noun} name.`);
      return;
    }
    if (isDuplicate(name, editing.id)) {
      setError('That name is already in the list.');
      return;
    }
    const args = [
      name,
      ...(withColor ? [color] : []),
      ...(withSchedulingFlags ? [{ includedInScheduling, assignablePositionDepartment, endsEmployment }] : []),
    ];
    const failure = await save.run(() => (editing.id === null ? onAdd(...args) : onRename(editing.id, ...args)));
    if (failure) setError(getSingleFieldError(failure, 'name'));
    else {
      setEditing(null);
      notify.success(`${`${noun[0].toUpperCase()}${noun.slice(1)}`} ${editing.id === null ? 'added' : 'saved'}`);
    }
  };

  // The numbers across the top, and each item's share of everyone.
  const counts = new Map(items.map((item) => [item.id, usageCount(item)]));
  const everyone = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const scheduled = items.filter((item) => item.includedInScheduling !== false).reduce((sum, item) => sum + counts.get(item.id), 0);
  const stats = withSchedulingFlags
    ? [
        { label: title === 'Status' ? 'Statuses' : title, value: items.length, note: `${protectedNames.length} built in`, color: 'var(--mantine-color-blue-6)' },
        { label: 'Employees', value: everyone, note: 'with one of these', color: 'var(--mantine-color-teal-6)' },
        { label: 'Can be scheduled', value: scheduled, note: 'their status is in scheduling', color: 'var(--mantine-color-grape-6)' },
        { label: 'Not scheduled', value: everyone - scheduled, note: 'resigned, on leave and the like', color: 'var(--mantine-color-orange-6)' },
      ]
    : [{ label: title, value: items.length, note: `${everyone} employees`, color: 'var(--mantine-color-blue-6)' }];

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          allowAdd && (
            <Button leftSection={<PlusIcon width={14} height={14} />} onClick={openAdd}>
              Add {noun}
            </Button>
          )
        }
        sticky
      />
      <PageBody className={layout.page}>

        <StatStrip stats={stats} />

        {items.length === 0 ? (
          <div className={layout.empty}>Nothing here yet.</div>
        ) : (
          <div className={layout.grid}>
            {[...items]
              .sort((a, b) => counts.get(b.id) - counts.get(a.id))
              .map((item) => {
                const count = counts.get(item.id);
                const isProtected = protectedNames.includes(item.name);
                const deleteDisabled = count > 0 || isProtected;
                const deleteTooltip = isProtected ? "Built in — can't be deleted" : count > 0 ? 'Reassign these employees first' : `Delete ${item.name}`;
                const color = `var(--mantine-color-${item.color ?? 'gray'}-6)`;
                return (
                  <div key={item.id} className={layout.card} data-accent={withColor || undefined} style={{ '--accent': color }}>
                    <div className={layout.cardHead}>
                      <div className={layout.cardTitle}>
                        <Group gap={6} wrap="nowrap">
                          <Text fw={700} truncate>
                            {item.name}
                          </Text>
                          {isProtected && (
                            <Badge variant="light" color="gray" size="xs" radius="sm" tt="none">
                              Built in
                            </Badge>
                          )}
                        </Group>
                        <Text size="xs" c="dimmed">
                          {everyone ? `${Math.round((count / everyone) * 100)}% of employees` : 'No employees yet'}
                        </Text>
                      </div>
                      <Group gap={2} wrap="nowrap" className={layout.cardActions}>
                        {allowEdit && (
                          <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${item.name}`} onClick={() => openEdit(item)}>
                            ✎
                          </ActionIcon>
                        )}
                        {allowDelete && (
                          <Tooltip label={deleteTooltip} position="left" withArrow disabled={!deleteDisabled}>
                            <ActionIcon variant="subtle" color="red" disabled={deleteDisabled} aria-label={`Delete ${item.name}`} onClick={() => setDeleting(item)}>
                              ✕
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Group>
                    </div>
                    <Group align="baseline" gap={6}>
                      <span className={layout.bigNumber}>{count}</span>
                      <Text size="sm" c="dimmed">
                        {count === 1 ? 'employee' : 'employees'}
                      </Text>
                    </Group>
                    <Meter share={everyone ? count / everyone : 0} color={color} />
                    {withSchedulingFlags && (
                      <Group gap={6}>
                        <Badge variant="light" color={item.includedInScheduling !== false ? 'teal' : 'gray'} size="sm" radius="sm" tt="none">
                          {item.includedInScheduling !== false ? 'In scheduling' : 'Not scheduled'}
                        </Badge>
                        <Badge variant="light" color={item.assignablePositionDepartment !== false ? 'blue' : 'gray'} size="sm" radius="sm" tt="none">
                          {item.assignablePositionDepartment !== false ? 'Has a position' : 'Position optional'}
                        </Badge>
                        {item.endsEmployment && (
                          <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                            Ends employment
                          </Badge>
                        )}
                      </Group>
                    )}
                  </div>
                );
              })}
          </div>
        )}

        <Modal
          opened={editing !== null}
          onClose={closeModal}
          title={<Text fw={600}>{editing?.id === null ? `Add ${noun}` : `Edit ${noun}`}</Text>}
          centered
          radius="lg"
        >
          <form onSubmit={handleSubmit}>
            <Stack gap="sm">
              <TextInput
                label="Name"
                variant="filled"
                data-autofocus
                value={value}
                error={error || undefined}
                onChange={(e) => {
                  setValue(e.currentTarget.value);
                  if (error) setError('');
                }}
              />
              {withColor && (
                <div>
                  <Text size="sm" fw={500} mb={6}>
                    Color
                  </Text>
                  <Group gap={8}>
                    {STATUS_COLOR_PALETTE.map((option) => (
                      <ColorSwatch
                        key={option}
                        component="button"
                        type="button"
                        color={`var(--mantine-color-${option}-6)`}
                        size={26}
                        aria-label={option}
                        onClick={() => setColor(option)}
                        className={classes.swatch}
                        style={{
                          cursor: 'pointer',
                          boxShadow: color === option ? `0 0 0 2px var(--mantine-color-body), 0 0 0 4px var(--mantine-color-${option}-6)` : 'none',
                        }}
                      />
                    ))}
                  </Group>
                </div>
              )}
              {withSchedulingFlags && (
                <Stack gap={4}>
                  <Checkbox
                    label="Included in scheduling"
                    description="Employees with this status can be assigned shifts and show up in a department's schedule."
                    checked={includedInScheduling}
                    onChange={(e) => setIncludedInScheduling(e.currentTarget.checked)}
                  />
                  <Checkbox
                    label="Assignable with a position and department"
                    description="On: employees with this status need a department and position. Off (a trainee not placed anywhere yet, say): they're optional — one can still be given."
                    checked={assignablePositionDepartment}
                    onChange={(e) => setAssignablePositionDepartment(e.currentTarget.checked)}
                  />
                  <Checkbox
                    label="Ends employment"
                    description="For a status like Resigned: the Employees list shows them as Ended, and their length of service is counted to the date this status took effect."
                    checked={endsEmployment}
                    onChange={(e) => setEndsEmployment(e.currentTarget.checked)}
                  />
                </Stack>
              )}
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
