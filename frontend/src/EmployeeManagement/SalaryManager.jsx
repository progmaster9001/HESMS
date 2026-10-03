import { useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, NumberInput, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { formatCurrency } from './employeeUtils';
import classes from './SalaryManager.module.css';

/**
 * Salary classifications — named pay tiers (e.g. "Minimum Salary", "Head
 * Designation Salary") that a position is assigned to from the Positions
 * tab, rather than typing a raw amount per position. Every add, edit and
 * delete happens in its own dialog rather than inline.
 *
 * `usageCount(item)` returns how many positions currently use that
 * classification; while it's greater than 0 the delete button is disabled.
 */
export default function SalaryManager({
  classifications,
  usageCount,
  onAdd,
  onSave,
  onRemove,
  allowAdd = true,
  allowEdit = true,
  allowDelete = true,
}) {
  const [editing, setEditing] = useState(null); // null | { id: null } (add) | { id } (edit)
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  // onAdd / onSave / onRemove are API calls (promises) — these track them.
  const save = useAsyncAction();
  const remove = useAsyncAction();

  const isDuplicate = (value, ignoreId) =>
    classifications.some((c) => c.id !== ignoreId && c.name.toLowerCase() === value.toLowerCase());

  const openAdd = () => {
    setEditing({ id: null });
    setName('');
    setAmount('');
    setError('');
  };

  const openEdit = (classification) => {
    setEditing({ id: classification.id });
    setName(classification.name);
    setAmount(classification.amount || '');
    setError('');
  };

  const closeModal = () => setEditing(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a classification name.');
      return;
    }
    if (isDuplicate(trimmedName, editing.id)) {
      setError('That classification already exists.');
      return;
    }
    const numericAmount = typeof amount === 'number' ? amount : Number(amount);
    const safeAmount = Number.isFinite(numericAmount) && numericAmount > 0 ? numericAmount : 0;

    const failure = await save.run(() =>
      editing.id === null ? onAdd(trimmedName, safeAmount) : onSave(editing.id, trimmedName, safeAmount)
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
          Pay tiers a position can be assigned to, e.g. "Minimum Salary" or "Head Designation Salary" — set each
          one's amount here, then pick it for a position from the Positions tab.
        </Text>

        {allowAdd && (
          <Button
            leftSection={<PlusIcon width={14} height={14} />}
            variant="light"
            onClick={openAdd}
            className={classes.headerAction}
          >
            Add classification
          </Button>
        )}
      </div>

      {classifications.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nothing here yet.
        </Text>
      ) : (
        <Stack gap={6}>
          {classifications.map((classification) => {
            const count = usageCount(classification);

            return (
              <div key={classification.id} className={classes.row}>
                <div className={classes.info}>
                  <Text size="sm" fw={500} truncate>
                    {classification.name}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {formatCurrency(classification.amount) || 'Not set'}
                  </Text>
                </div>
                <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                  {count} {count === 1 ? 'position' : 'positions'}
                </Badge>
                <Group gap={2} wrap="nowrap">
                  {allowEdit && (
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={`Edit ${classification.name}`}
                      onClick={() => openEdit(classification)}
                    >
                      ✎
                    </ActionIcon>
                  )}
                  {allowDelete && (
                    <Tooltip
                      label={count > 0 ? 'Reassign these positions first' : `Delete ${classification.name}`}
                      position="left"
                      withArrow
                      disabled={count === 0}
                    >
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        disabled={count > 0}
                        aria-label={`Delete ${classification.name}`}
                        onClick={() => setDeleting(classification)}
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
        title={<Text fw={600}>{editing?.id === null ? 'Add classification' : 'Edit classification'}</Text>}
        centered
        radius="lg"
      >
        <form onSubmit={handleSubmit}>
          <Stack gap="sm">
            <TextInput
              label="Name"
              placeholder="e.g. Minimum Salary"
              variant="filled"
              data-autofocus
              value={name}
              error={error || undefined}
              onChange={(e) => {
                setName(e.currentTarget.value);
                if (error) setError('');
              }}
            />
            <NumberInput
              label="Monthly amount"
              placeholder="e.g. 15000"
              variant="filled"
              prefix="₱"
              thousandSeparator=","
              min={0}
              hideControls
              value={amount}
              onChange={setAmount}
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
