import { useState } from 'react';
import { Alert, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { useStatuses } from '../hooks/useStatuses';
import { getErrorMessage, getFieldErrors, getSingleFieldError } from '../utils/apiErrors';
import SignatoryPicker from './SignatoryPicker';
import { departmentScopeIds } from './scheduleUtils';

export const MAX_NOTES_LENGTH = 1000;

/**
 * The two details of an existing schedule that the shift-assignment page can change: who signs it
 * (up to two of its department's employees; the approver from Print Settings always signs third)
 * and its notes (printed under the table and the legend). `onSave(patch)` saves
 * ({ signatoryIds } or { notes }) and rejects with an ApiError, which the dialog shows.
 *
 *   <SignatoriesDialog opened={…} record={schedule} employees={…} departments={…} positions={…} onSave={…} onClose={…} />
 *   <NotesDialog opened={…} record={schedule} onSave={…} onClose={…} />
 */
export function SignatoriesDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Signatories</Text>} centered radius="lg">
      {/* Mounted only while open, so each opening starts from what's saved. */}
      {opened && <SignatoriesForm {...props} onClose={onClose} />}
    </Modal>
  );
}

function SignatoriesForm({ record, employees, departments, positions, onSave, onClose }) {
  const statuses = useStatuses();
  const [signatoryIds, setSignatoryIds] = useState(record.signatoryIds ?? []);
  const save = useAsyncAction();

  // The schedule's department (with its sub-departments), minus anyone whose status keeps them off
  // schedules (e.g. Resigned) — the same people the API accepts.
  const scope = departmentScopeIds(departments, record.departmentId);
  const excluded = new Set(statuses.data.filter((s) => s.includedInScheduling === false).map((s) => s.name));
  const members = employees.filter((e) => scope.includes(e.departmentId) && !excluded.has(e.status));

  const handleSave = async () => {
    const failure = await save.run(() => onSave({ signatoryIds }));
    if (!failure) onClose();
  };

  return (
    <Stack gap="md">
      <SignatoryPicker members={members} positions={positions} value={signatoryIds} onChange={setSignatoryIds} />
      {save.error && (
        <Alert color="red" variant="light" radius="md" role="alert">
          {getSingleFieldError(save.error, 'signatoryIds')}
        </Alert>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSave} loading={save.pending}>
          Save
        </Button>
      </Group>
    </Stack>
  );
}

export function NotesDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Notes</Text>} centered radius="lg">
      {opened && <NotesForm {...props} onClose={onClose} />}
    </Modal>
  );
}

function NotesForm({ record, onSave, onClose }) {
  const [notes, setNotes] = useState(record.notes ?? '');
  const save = useAsyncAction();
  const notesError = getFieldErrors(save.error).notes;

  const handleSave = async () => {
    const failure = await save.run(() => onSave({ notes: notes.trim() }));
    if (!failure) onClose();
  };

  return (
    <Stack gap="md">
      <Textarea
        label="Notes"
        description="Printed under the schedule (below the legend when it's shown). Leave it empty for no notes."
        placeholder="e.g. Holiday duty on the 25th is paid double."
        variant="filled"
        autosize
        minRows={4}
        maxRows={10}
        maxLength={MAX_NOTES_LENGTH}
        data-autofocus
        value={notes}
        error={notesError}
        onChange={(e) => setNotes(e.currentTarget.value)}
      />
      <Text size="xs" c="dimmed" ta="right" mt={-10}>
        {notes.length}/{MAX_NOTES_LENGTH}
      </Text>
      {save.error && !notesError && (
        <Alert color="red" variant="light" radius="md" role="alert">
          {getErrorMessage(save.error)}
        </Alert>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSave} loading={save.pending}>
          Save
        </Button>
      </Group>
    </Stack>
  );
}
