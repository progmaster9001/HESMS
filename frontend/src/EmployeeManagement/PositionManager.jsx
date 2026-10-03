import { useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Checkbox, Group, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { departmentSelectData, formatCurrency } from './employeeUtils';
import classes from './PositionManager.module.css';

const emptyDraft = (departments) => ({
  name: '',
  suffix: '',
  departmentId: departments[0]?.id ?? '',
  salaryClassificationId: '',
  requiresLicense: false,
  canSign: false,
});

/**
 * Job titles: each belongs to one department — so the employee form only
 * offers positions from the department already chosen there — and to one
 * salary classification, picked from whatever's set up in the Salaries tab
 * (that's where the actual amount lives, not here). The suffix set here is
 * what Employee Management auto-fills once someone picks that position (and what prints after
 * their name on the schedule). Ticking "can be a signatory" lets employees holding the position be
 * picked to sign printed schedules.
 *
 * Every add, edit and delete happens in its own dialog rather than inline.
 */
export default function PositionManager({
  positions,
  departments = [],
  salaryClassifications = [],
  usageCount,
  onAdd,
  onSave,
  onRemove,
  allowAdd = true,
  allowEdit = true,
  allowDelete = true,
}) {
  const [editing, setEditing] = useState(null); // null | { id: null } (add) | { id } (edit)
  const [draft, setDraft] = useState(emptyDraft(departments));
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  // onAdd / onSave / onRemove are API calls (promises) — these track them.
  const save = useAsyncAction();
  const remove = useAsyncAction();

  const departmentById = Object.fromEntries(departments.map((d) => [d.id, d]));
  const departmentOptions = departmentSelectData(departments);
  const salaryById = Object.fromEntries(salaryClassifications.map((s) => [s.id, s]));
  const salaryOptions = salaryClassifications.map((s) => ({
    value: s.id,
    label: `${s.name} (${formatCurrency(s.amount) || 'not set'})`,
  }));

  const isDuplicate = (name, ignoreId) =>
    positions.some((p) => p.id !== ignoreId && p.name.toLowerCase() === name.toLowerCase());

  const openAdd = () => {
    setEditing({ id: null });
    setDraft(emptyDraft(departments));
    setError('');
  };

  const openEdit = (position) => {
    setEditing({ id: position.id });
    setDraft({
      name: position.name,
      suffix: position.suffix ?? '',
      departmentId: position.departmentId ?? departments[0]?.id ?? '',
      salaryClassificationId: position.salaryClassificationId ?? '',
      requiresLicense: position.requiresLicense ?? false,
      canSign: position.canSign ?? false,
    });
    setError('');
  };

  const closeModal = () => setEditing(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      setError('Enter a position name.');
      return;
    }
    if (isDuplicate(name, editing.id)) {
      setError('That position already exists.');
      return;
    }
    if (!draft.departmentId) {
      setError('Choose a department.');
      return;
    }

    const suffix = draft.suffix.trim();
    const failure = await save.run(() =>
      editing.id === null
        ? onAdd(name, suffix, draft.requiresLicense, draft.departmentId, draft.salaryClassificationId, draft.canSign)
        : onSave(editing.id, name, suffix, draft.requiresLicense, draft.departmentId, draft.salaryClassificationId, draft.canSign)
    );
    if (failure) setError(getSingleFieldError(failure, 'name'));
    else setEditing(null);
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
          Each belongs to one department and one salary classification — set what a classification pays from the
          Salaries tab.
        </Text>

        {allowAdd && (
          <div className={classes.headerAction}>
            <Button
              leftSection={<PlusIcon width={14} height={14} />}
              variant="light"
              onClick={openAdd}
              disabled={departments.length === 0}
            >
              Add position
            </Button>
            {departments.length === 0 && (
              <Text size="xs" c="dimmed" mt={4}>
                Add a department first — positions need one to belong to.
              </Text>
            )}
          </div>
        )}
      </div>

      {positions.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nothing here yet.
        </Text>
      ) : (
        <Stack gap={6}>
          {positions.map((position) => {
            const count = usageCount(position);

            return (
              <div key={position.id} className={classes.row}>
                <div className={classes.info}>
                  <Text size="sm" fw={500} truncate>
                    {position.name}
                  </Text>
                  {position.suffix && (
                    <Badge variant="outline" color="gray" size="sm" radius="sm" tt="none">
                      {position.suffix}
                    </Badge>
                  )}
                  {position.canSign && (
                    <Badge variant="light" color="grape" size="sm" radius="sm" tt="none">
                      Signatory
                    </Badge>
                  )}
                  {position.requiresLicense && (
                    <Badge variant="light" color="orange" size="sm" radius="sm" tt="none">
                      PRC required
                    </Badge>
                  )}
                  {departmentById[position.departmentId] && (
                    <Badge variant="light" color="blue" size="sm" radius="sm" tt="none">
                      {departmentById[position.departmentId].name}
                    </Badge>
                  )}
                  {salaryById[position.salaryClassificationId] && (
                    <Badge variant="light" color="teal" size="sm" radius="sm" tt="none">
                      {salaryById[position.salaryClassificationId].name}
                    </Badge>
                  )}
                </div>
                <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                  {count} {count === 1 ? 'employee' : 'employees'}
                </Badge>
                <Group gap={2} wrap="nowrap">
                  {allowEdit && (
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={`Edit ${position.name}`}
                      onClick={() => openEdit(position)}
                    >
                      ✎
                    </ActionIcon>
                  )}
                  {allowDelete && (
                    <Tooltip
                      label={count > 0 ? 'Reassign these employees first' : `Delete ${position.name}`}
                      position="left"
                      withArrow
                      disabled={count === 0}
                    >
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        disabled={count > 0}
                        aria-label={`Delete ${position.name}`}
                        onClick={() => setDeleting(position)}
                      >
                        ✕
                      </ActionIcon>
                    </Tooltip>
                  )}
                </Group>
              </div>
            );
          })}
        </Stack>
      )}

      <Modal
        opened={editing !== null}
        onClose={closeModal}
        title={<Text fw={600}>{editing?.id === null ? 'Add position' : 'Edit position'}</Text>}
        centered
        radius="lg"
      >
        <form onSubmit={handleSubmit}>
          <Stack gap="sm">
            <TextInput
              label="Position name"
              placeholder="e.g. Registered Nurse"
              variant="filled"
              data-autofocus
              value={draft.name}
              error={error || undefined}
              onChange={(e) => {
                const { value } = e.currentTarget;
                setDraft((d) => ({ ...d, name: value }));
                if (error) setError('');
              }}
            />
            <TextInput
              label="Suffix"
              placeholder="e.g. RN"
              variant="filled"
              value={draft.suffix}
              onChange={(e) => {
                const { value } = e.currentTarget;
                setDraft((d) => ({ ...d, suffix: value }));
              }}
            />
            <Select
              label="Department"
              placeholder="Choose a department"
              variant="filled"
              data={departmentOptions}
              value={draft.departmentId || null}
              onChange={(value) => value !== null && setDraft((d) => ({ ...d, departmentId: value }))}
              allowDeselect={false}
            />
            <Select
              label="Salary classification"
              placeholder={salaryOptions.length ? 'Choose a classification' : 'Add one in the Salaries tab first'}
              variant="filled"
              data={salaryOptions}
              value={draft.salaryClassificationId || null}
              onChange={(value) => setDraft((d) => ({ ...d, salaryClassificationId: value ?? '' }))}
              disabled={salaryOptions.length === 0}
              clearable
            />
            <Checkbox
              label="Requires a PRC license number"
              checked={draft.requiresLicense}
              onChange={(e) => {
                // Read before the updater runs — currentTarget is null by the time React calls it.
                const { checked } = e.currentTarget;
                setDraft((d) => ({ ...d, requiresLicense: checked }));
              }}
            />
            <Checkbox
              label="Employees with this position can be a signatory"
              description="They can be picked to sign printed schedules (Create Schedule and presets)."
              checked={draft.canSign}
              onChange={(e) => {
                const { checked } = e.currentTarget;
                setDraft((d) => ({ ...d, canSign: checked }));
              }}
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
