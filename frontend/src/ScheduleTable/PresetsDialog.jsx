import { useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, Input, Paper, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { isStatusSchedulable } from '../EmployeeManagement/employeeUtils';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import DepartmentPicker from './DepartmentPicker';
import EmployeePicker from './EmployeePicker';
import SignatoryPicker from './SignatoryPicker';
import { departmentScopeIds, isSignatoryEligible } from './scheduleUtils';
import classes from './CreateScheduleForm.module.css';

/**
 * Presets: named, reusable rosters — a name, a department (or whole department), and which of its
 * employees are in it — saved ahead of time so Create Schedule can start from one (see
 * CreateScheduleForm.jsx) instead of re-picking the same crew every period. A preset isn't tied to
 * any month/period; whether each of its people is actually free is only decided when a schedule is
 * created from it. `presets` is `{ [id]: { id, name, departmentId, employeeIds, signatoryIds } }`.
 *
 * A preset also carries its signatories — up to two of its department's employees who sign the
 * printout (the approver set in Print Settings always signs third; see SignatoryPicker.jsx).
 *
 * Opens on the list of existing presets (edit / delete each, or add a new one); adding or editing
 * swaps the dialog to the editor — name, department tree, and the same searchable employee
 * checklist Create Schedule uses — and widens it for the two-column layout.
 *
 * `onSavePreset(id | null, preset)` and `onDeletePreset(id)` are API calls (promises); a rejection
 * keeps the editor open and shows why.
 */
export default function PresetsDialog({
  opened,
  onClose,
  departments,
  employees: allEmployees,
  positions = [],
  statuses = [],
  presets,
  onSavePreset,
  onDeletePreset,
  selectableIds = null,
}) {
  const [editing, setEditing] = useState(null); // null | { id: string | null } (id null = new)
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [signatoryIds, setSignatoryIds] = useState([]);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const save = useAsyncAction();
  const remove = useAsyncAction();

  // Same rule as Create Schedule: statuses set to not be included in scheduling are never offered.
  const employees = allEmployees.filter((e) => isStatusSchedulable(statuses, e.status));
  const departmentName = (id) => departments.find((d) => d.id === id)?.name;
  const membersOf = (deptId) => {
    const scope = departmentScopeIds(departments, deptId);
    return employees.filter((e) => scope.includes(e.departmentId));
  };

  const list = Object.values(presets);

  const openAdd = () => {
    setEditing({ id: null });
    setName('');
    setDepartmentId(null);
    setSelectedIds(new Set());
    setSignatoryIds([]);
    setError('');
  };

  const openEdit = (preset) => {
    setEditing({ id: preset.id });
    setName(preset.name);
    setDepartmentId(preset.departmentId);
    setSelectedIds(new Set(preset.employeeIds));
    setSignatoryIds(preset.signatoryIds ?? []);
    setError('');
  };

  const closeEditor = () => setEditing(null);

  const chooseDepartment = (value) => {
    setDepartmentId(value);
    // A fresh department starts with everyone in it checked (uncheck who isn't in this crew).
    setSelectedIds(new Set(membersOf(value).map((e) => e.id)));
    setSignatoryIds([]); // picked from the department, so a new one starts clean
  };

  const members = departmentId ? membersOf(departmentId) : [];
  const canSave = name.trim() !== '' && Boolean(departmentId) && [...selectedIds].some((id) => members.some((e) => e.id === id));

  const handleSave = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Enter a preset name.');
      return;
    }
    if (!canSave) return;
    const failure = await save.run(() =>
      onSavePreset(editing.id, {
        name: name.trim(),
        departmentId,
        employeeIds: members.filter((e) => selectedIds.has(e.id)).map((e) => e.id),
        signatoryIds: signatoryIds.filter((sid) => members.some((e) => e.id === sid && isSignatoryEligible(positions, e))),
      })
    );
    if (failure) setError(getSingleFieldError(failure, 'name'));
    else closeEditor();
  };

  const handleClose = () => {
    closeEditor();
    onClose();
  };

  const candidates = members.map((employee) => ({ employee }));

  return (
    <>
      <Modal
        opened={opened}
        onClose={handleClose}
        title={<Text fw={600} size="lg">{editing ? (editing.id === null ? 'New preset' : 'Edit preset') : 'Presets'}</Text>}
        size={editing ? 'min(960px, 95vw)' : 'lg'}
        radius="lg"
        padding="xl"
        centered
        overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
      >
        {editing ? (
          <form onSubmit={handleSave} noValidate>
            <Stack gap="lg">
              <Group align="flex-start" gap="xl" wrap="wrap">
                <Stack gap="md" className={classes.formColumn}>
                  <TextInput
                    label="Preset name"
                    placeholder="e.g. Nursing day crew"
                    variant="filled"
                    data-autofocus
                    value={name}
                    error={error || undefined}
                    onChange={(e) => {
                      setName(e.currentTarget.value);
                      if (error) setError('');
                    }}
                  />
                  <Input.Wrapper label="Department">
                    <DepartmentPicker departments={departments} employees={employees} value={departmentId} onChange={chooseDepartment} selectableIds={selectableIds} />
                  </Input.Wrapper>
                  {departmentId && members.length > 0 && (
                    <SignatoryPicker members={members} positions={positions} value={signatoryIds} onChange={setSignatoryIds} />
                  )}
                </Stack>

                {departmentId && (
                  <Input.Wrapper
                    label="Who's in this preset"
                    className={classes.employeeColumn}
                    description="Check everyone who belongs to this crew."
                  >
                    {members.length === 0 ? (
                      <Text size="sm" c="dimmed" mt={4}>
                        Nobody's assigned to this department yet.
                      </Text>
                    ) : (
                      <EmployeePicker
                        key={departmentId}
                        candidates={candidates}
                        selectedIds={selectedIds}
                        onSelectedIdsChange={setSelectedIds}
                        departmentId={departmentId}
                        departmentName={departmentName}
                      />
                    )}
                  </Input.Wrapper>
                )}
              </Group>

              <Group justify="flex-end">
                <Button variant="default" onClick={closeEditor}>
                  Back
                </Button>
                <Button type="submit" disabled={!canSave} loading={save.pending}>
                  Save preset
                </Button>
              </Group>
            </Stack>
          </form>
        ) : (
          <Stack gap="md">
            <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
              <Text size="sm" c="dimmed" style={{ flex: '1 1 240px' }}>
                Save a crew once, then pick it in Create Schedule instead of choosing everyone again.
              </Text>
              <Button leftSection={<PlusIcon width={14} height={14} />} variant="light" onClick={openAdd}>
                New preset
              </Button>
            </Group>

            {remove.error && (
              <Alert color="red" variant="light" radius="md" withCloseButton onClose={remove.reset} role="alert">
                Unable to delete: {getErrorMessage(remove.error)}
              </Alert>
            )}

            {list.length === 0 ? (
              <Text size="sm" c="dimmed">
                No presets yet.
              </Text>
            ) : (
              <Stack gap="xs">
                {list.map((preset) => (
                  <Paper key={preset.id} withBorder radius="md" p="sm">
                    <Group justify="space-between" wrap="nowrap" gap="sm">
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" fw={600} truncate>
                          {preset.name}
                        </Text>
                        <Group gap={6}>
                          <Badge variant="light" color="teal" size="sm" radius="sm" tt="none">
                            {departmentName(preset.departmentId) ?? 'Deleted department'}
                          </Badge>
                          <Text size="xs" c="dimmed">
                            {preset.employeeIds.length} {preset.employeeIds.length === 1 ? 'employee' : 'employees'}
                          </Text>
                        </Group>
                      </div>
                      <Group gap={2} wrap="nowrap">
                        <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${preset.name}`} onClick={() => openEdit(preset)}>
                          ✎
                        </ActionIcon>
                        <Tooltip label={`Delete ${preset.name}`} position="left" withArrow>
                          <ActionIcon variant="subtle" color="red" aria-label={`Delete ${preset.name}`} onClick={() => setDeleting(preset)}>
                            ✕
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Group>
                  </Paper>
                ))}
              </Stack>
            )}

            <Group justify="flex-end">
              <Button variant="default" onClick={handleClose}>
                Close
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <ConfirmDeleteModal
        opened={deleting !== null}
        title={`Delete ${deleting?.name ?? ''}?`}
        description="This can't be undone. Schedules already created from it aren't affected."
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          remove.run(() => onDeletePreset(deleting.id));
          setDeleting(null);
        }}
      />
    </>
  );
}
