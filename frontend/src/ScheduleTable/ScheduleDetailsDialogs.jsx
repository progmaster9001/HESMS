import { useState } from 'react';
import { Alert, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { useSchedules } from '../hooks/useSchedules';
import { useStatuses } from '../hooks/useStatuses';
import EmployeePicker from './EmployeePicker';
import classes from './ScheduleDetailsDialogs.module.css';
import { getErrorMessage, getFieldErrors, getSingleFieldError } from '../utils/apiErrors';
import SignatoryPicker from './SignatoryPicker';
import { departmentScopeIds, scheduleContaining } from './scheduleUtils';

export const MAX_NOTES_LENGTH = 1000;

/**
 * The details of an existing schedule that the shift-assignment page can change: who's on it
 * (EmployeesDialog — Confirm only stages it: the page saves it with the shifts), who signs it (as many of its department's employees as Print Settings leaves
 * for each schedule) and its notes (printed under the table and the legend). `onSave(patch)` saves
 * ({ employeeIds }, { signatoryIds } or { notes }) and rejects with an ApiError, which the dialog shows.
 *
 *   <EmployeesDialog opened={…} record={schedule} currentIds={roster} employees={…} departments={…} onConfirm={(ids) => …} onClose={…} />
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
 * Who's on the schedule: its department's schedulable staff (everyone saved on it too), ticked when
 * on the roster as it stands (`currentIds`, which may not be saved yet). Anyone on another schedule
 * this period is locked out, tagged with which. Cancel / Confirm stay in view while the dialog
 * scrolls. Confirm hands the choice to the page
 * (`onConfirm(ids)`): nothing is saved until the page's Save, and its Discard undoes it.
 */
function EmployeesForm({ record, currentIds, employees, departments, onConfirm, onClose }) {
  const statuses = useStatuses();
  const schedules = useSchedules();
  const [selectedIds, setSelectedIds] = useState(() => new Set(currentIds));

  const scope = departmentScopeIds(departments, record.departmentId);
  const excluded = new Set(statuses.data.filter((s) => s.includedInScheduling === false).map((s) => s.name));
  // Shown first: the people on the roster as it stands, or saved on it.
  const onRoster = new Set([...record.employeeIds, ...currentIds]);
  const current = new Set(currentIds);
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

  const changesHere = [...selectedIds].some((id) => !current.has(id)) || currentIds.some((id) => !selectedIds.has(id));

  const handleConfirm = () => {
    // The roster keeps its order; the newly added go at the end.
    onConfirm([...currentIds.filter((id) => selectedIds.has(id)), ...[...selectedIds].filter((id) => !current.has(id))]);
    onClose();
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
      {/* Stays at the bottom of the dialog while it scrolls. */}
      <Group justify="flex-end" gap="xs" className={classes.stickyActions}>
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleConfirm} disabled={selectedIds.size === 0 || !changesHere}>
          Confirm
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
