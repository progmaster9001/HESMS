import { useState } from 'react';
import { Alert, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { useSchedules } from '../hooks/useSchedules';
import { useStatuses } from '../hooks/useStatuses';
import EmployeePicker from './EmployeePicker';
import { getErrorMessage, getFieldErrors, getSingleFieldError } from '../utils/apiErrors';
import SignatoryPicker from './SignatoryPicker';
import { departmentScopeIds, scheduleContaining } from './scheduleUtils';

export const MAX_NOTES_LENGTH = 1000;

/**
 * The details of an existing schedule that the shift-assignment page can change: who's on it
 * (EmployeesDialog), who signs it (as many of its department's employees as Print Settings leaves
 * for each schedule) and its notes (printed under the table and the legend). `onSave(patch)` saves
 * ({ employeeIds }, { signatoryIds } or { notes }) and rejects with an ApiError, which the dialog shows.
 *
 *   <EmployeesDialog opened={…} record={schedule} employees={…} departments={…} onSave={…} onClose={…} />
 *   <SignatoriesDialog opened={…} record={schedule} employees={…} departments={…} positions={…} onSave={…} onClose={…} />
 *   <NotesDialog opened={…} record={schedule} onSave={…} onClose={…} />
 */
export function EmployeesDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Employees on this schedule</Text>} centered radius="lg" size="lg">
      {opened && <EmployeesForm {...props} onClose={onClose} />}
    </Modal>
  );
}

/**
 * Who's on the schedule: its department's schedulable staff (everyone already on it too), ticked
 * when on it. Anyone on another schedule this period is locked out, tagged with which. Saving takes
 * the removed off — with their shifts in this period — and adds the new ones with none yet.
 */
function EmployeesForm({ record, employees, departments, onSave, onClose }) {
  const statuses = useStatuses();
  const schedules = useSchedules();
  const [selectedIds, setSelectedIds] = useState(() => new Set(record.employeeIds));
  const save = useAsyncAction();

  const scope = departmentScopeIds(departments, record.departmentId);
  const excluded = new Set(statuses.data.filter((s) => s.includedInScheduling === false).map((s) => s.name));
  const onRoster = new Set(record.employeeIds);
  const others = Object.fromEntries(Object.entries(schedules.data).filter(([id]) => id !== record.id));
  const departmentName = (id) => departments.find((d) => d.id === id)?.name;
  // On the schedule first, then the rest available, then the ones another schedule has.
  const candidates = employees
    .filter((e) => onRoster.has(e.id) || (scope.includes(e.departmentId) && !excluded.has(e.status)))
    .map((employee) => {
      const elsewhere = scheduleContaining(others, record.year, record.month, record.period, employee.id);
      return { employee, lockedLabel: elsewhere ? `In "${elsewhere.name}"` : undefined };
    })
    .sort((a, b) => Number(Boolean(a.lockedLabel)) - Number(Boolean(b.lockedLabel)) || Number(!onRoster.has(a.employee.id)) - Number(!onRoster.has(b.employee.id)));

  const removed = record.employeeIds.filter((id) => !selectedIds.has(id));
  const added = [...selectedIds].filter((id) => !onRoster.has(id));
  const nameOf = (id) => employees.find((e) => e.id === id)?.name ?? 'Someone';

  const handleSave = async () => {
    // The roster keeps its order; the newly added go at the end.
    const employeeIds = [...record.employeeIds.filter((id) => selectedIds.has(id)), ...added];
    const failure = await save.run(() => onSave({ employeeIds }));
    if (!failure) onClose();
  };

  return (
    <Stack gap="md">
      <EmployeePicker
        candidates={candidates}
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
        departmentId={record.departmentId}
        departmentName={departmentName}
      />
      {(removed.length > 0 || added.length > 0) && (
        <Alert color={removed.length > 0 ? 'orange' : 'teal'} variant="light" radius="md">
          {added.length > 0 && <div>Adding {added.map(nameOf).join(', ')} — with no shifts yet.</div>}
          {removed.length > 0 && (
            <div>
              Taking off {removed.map(nameOf).join(', ')} — their shifts in this period are cleared.
            </div>
          )}
        </Alert>
      )}
      {save.error && (
        <Alert color="red" variant="light" radius="md" role="alert">
          {getSingleFieldError(save.error, 'employeeIds')}
        </Alert>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSave} loading={save.pending} disabled={selectedIds.size === 0 || (removed.length === 0 && added.length === 0)}>
          Save
        </Button>
      </Group>
    </Stack>
  );
}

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
