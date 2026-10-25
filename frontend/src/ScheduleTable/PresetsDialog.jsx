import { useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, Input, Paper, SegmentedControl, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { isStatusSchedulable } from '../EmployeeManagement/employeeUtils';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import DepartmentPicker from './DepartmentPicker';
import EmployeePicker from './EmployeePicker';
import { SignatoryField } from './SignatoryPicker';
import { byAuthority, coveredDepartmentIds, departmentFields, departmentLabel, inScheduleScope, isSignatoryEligible, pickedDepartmentIds } from './scheduleUtils';
import { blankSignatoryPosition } from './printUtilsProperties';
import classes from './CreateScheduleForm.module.css';
import browserClasses from './ScheduleBrowser.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

/**
 * Presets: named, reusable rosters — a name, a department (or whole department, or several of its
 * sub-departments), and which of its
 * employees are in it — saved ahead of time so Create Schedule can start from one (see
 * CreateScheduleForm.jsx) instead of re-picking the same group every period. A preset isn't tied to
 * any month/period; whether each of its people is actually free is only decided when a schedule is
 * created from it. `presets` is `{ [id]: { id, name, departmentId, subDepartmentIds, employeeIds, signatoryIds } }`.
 *
 * A preset also carries its signatories — its department's employees who sign the printout, as
 * many as Print Settings leaves for each schedule (see SignatoryPicker.jsx).
 *
 * Opens on the list of existing presets (edit / delete each, or add a new one); adding or editing
 * swaps the dialog to the editor — name, department tree, and the same searchable employee
 * checklist Create Schedule uses — and widens it for the two-column layout, as tall as Create
 * Schedule's, with the list scrolling and Back / Save preset staying at the bottom.
 *
 * The employees keep an order — the order a schedule made from the preset lists them in. The
 * employee column's Order view arranges it (up / down); anyone ticked who hasn't been placed yet
 * follows in the usual order (designation level, department, position, ID number).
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
  const [departmentIds, setDepartmentIds] = useState([]); // DepartmentPicker's: one, or several sub-departments
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [signatoryIds, setSignatoryIds] = useState([]);
  // The employees' order as arranged (ids); see `ordered` below.
  const [order, setOrder] = useState([]);
  const [view, setView] = useState('choose'); // the employee column: 'choose' (tick) or 'order'
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const save = useAsyncAction();
  const remove = useAsyncAction();

  // Same rule as Create Schedule: statuses set to not be included in scheduling are never offered.
  const employees = allEmployees.filter((e) => isStatusSchedulable(statuses, e.status));
  const departmentName = (id) => departments.find((d) => d.id === id)?.name;
  // The departments' employees, and those of others set to be scheduled there (as Create Schedule).
  const membersOf = (ids) => {
    const scope = coveredDepartmentIds(departments, departmentFields(departments, ids));
    return employees.filter((e) => inScheduleScope(e, scope));
  };

  const list = Object.values(presets);

  const openAdd = () => {
    setEditing({ id: null });
    setName('');
    setDepartmentIds([]);
    setSelectedIds(new Set());
    setSignatoryIds([]);
    setOrder([]);
    setView('choose');
    setError('');
  };

  const openEdit = (preset) => {
    setEditing({ id: preset.id });
    setName(preset.name);
    setDepartmentIds(pickedDepartmentIds(preset));
    setSelectedIds(new Set(preset.employeeIds));
    setSignatoryIds(preset.signatoryIds ?? []);
    setOrder(preset.employeeIds);
    setView('choose');
    setError('');
  };

  const closeEditor = () => setEditing(null);

  const chooseDepartment = (value) => {
    setDepartmentIds(value);
    // A fresh department starts with everyone in it checked (uncheck who isn't in this group);
    // those of other departments set to be scheduled here are listed but left to tick.
    const scope = coveredDepartmentIds(departments, departmentFields(departments, value));
    setSelectedIds(new Set(membersOf(value).filter((e) => scope.includes(e.departmentId)).map((e) => e.id)));
    setSignatoryIds([]); // picked from the department, so a new one starts clean
    setOrder([]);
  };

  const { departmentId } = departmentFields(departments, departmentIds);
  const members = departmentIds.length ? membersOf(departmentIds) : [];
  const canSave = name.trim() !== '' && departmentIds.length > 0 && [...selectedIds].some((id) => members.some((e) => e.id === id));

  // Who's in it, in order: the ones arranged (still ticked), then any other ticked member in the
  // usual order (designation level, department, position, ID number).
  const memberById = new Map(members.map((e) => [e.id, e]));
  const arranged = order.filter((id) => selectedIds.has(id) && memberById.has(id));
  const ordered = [
    ...arranged,
    ...byAuthority(members.filter((e) => selectedIds.has(e.id) && !arranged.includes(e.id)), positions, departments).map((e) => e.id),
  ];
  const move = (index, delta) => {
    const next = [...ordered];
    const [id] = next.splice(index, 1);
    next.splice(index + delta, 0, id);
    setOrder(next);
  };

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
        ...departmentFields(departments, departmentIds),
        employeeIds: ordered,
        signatoryIds: signatoryIds.filter(
          (sid) => blankSignatoryPosition(sid) !== null || members.some((e) => e.id === sid && isSignatoryEligible(positions, e))
        ),
      })
    );
    if (failure) setError(getSingleFieldError(failure, 'name'));
    else {
      closeEditor();
      notify.success(`${name.trim()} saved`);
    }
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
        classNames={editing ? { content: browserClasses.tallContent, body: browserClasses.tallBody } : undefined}
        radius="lg"
        padding="xl"
        centered
        overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
      >
        {editing ? (
          <form onSubmit={handleSave} noValidate className={classes.form}>
            <Stack gap="lg" className={classes.formStack}>
              {/* As Create Schedule: the name and the signatories across the top; below, the
                  department tree on the left and the employee list on the right. */}
              <div className={classes.topFields}>
                <TextInput
                  label="Preset name"
                  placeholder="e.g. Nursing day group"
                  variant="filled"
                  data-autofocus
                  value={name}
                  error={error || undefined}
                  onChange={(e) => {
                    setName(e.currentTarget.value);
                    if (error) setError('');
                  }}
                  className={classes.nameField}
                />
                <SignatoryField
                  members={members}
                  positions={positions}
                  value={signatoryIds}
                  onChange={setSignatoryIds}
                  disabled={departmentIds.length === 0}
                  className={classes.signatoryField}
                />
              </div>

              <div className={classes.columns}>
                <Input.Wrapper label="Department" className={classes.departmentColumn}>
                  <DepartmentPicker departments={departments} employees={employees} value={departmentIds} onChange={chooseDepartment} selectableIds={selectableIds} />
                </Input.Wrapper>

                {/* Always shown, like Create Schedule's; until a department is chosen it says so. */}
                <Input.Wrapper label="Who's in this preset" className={classes.employeeColumn}>
                  {departmentIds.length === 0 ? (
                    <div className={classes.employeePlaceholder}>
                      <Text size="sm" fw={600}>
                        Select a department first
                      </Text>
                      <Text size="xs" c="dimmed">
                        Its employees are listed here to choose from.
                      </Text>
                    </div>
                  ) : members.length === 0 ? (
                    <Text size="sm" c="dimmed" mt={4}>
                      Nobody's assigned to this department yet.
                    </Text>
                  ) : (
                    <>
                      {/* Tick who's in it, or arrange the order they're listed in on its schedules. */}
                      <SegmentedControl
                        size="xs"
                        mt={4}
                        mb={4}
                        value={view}
                        onChange={setView}
                        aria-label="Choose or order the employees"
                        data={[
                          { value: 'choose', label: 'Choose' },
                          { value: 'order', label: `Order · ${ordered.length}` },
                        ]}
                      />
                      {view === 'choose' ? (
                        <EmployeePicker
                          key={departmentIds.join(',')}
                          candidates={candidates}
                          selectedIds={selectedIds}
                          onSelectedIdsChange={setSelectedIds}
                          departmentId={departmentId}
                          departmentName={departmentName}
                          groupIds={coveredDepartmentIds(departments, departmentFields(departments, departmentIds))}
                        />
                      ) : (
                        <>
                          <Group justify="space-between" gap="xs" mb={4}>
                            <Text size="xs" c="dimmed">
                              The order a schedule made from this preset lists them in.
                            </Text>
                            <Button variant="subtle" size="compact-xs" onClick={() => setOrder([])} disabled={order.length === 0}>
                              Reset to designation order
                            </Button>
                          </Group>
                          <div className={classes.candidateScroll}>
                            {ordered.length === 0 ? (
                              <Text size="sm" c="dimmed">
                                Nobody ticked yet.
                              </Text>
                            ) : (
                              ordered.map((id, index) => {
                                const employee = memberById.get(id);
                                return (
                                  <div key={id} className={classes.orderRow}>
                                    <span className={classes.orderNumber}>{index + 1}.</span>
                                    <div className={classes.candidateText}>
                                      <Text size="sm" fw={600} truncate>
                                        {employee.name}
                                      </Text>
                                      <Text size="xs" c="dimmed" truncate>
                                        {employee.position || 'No position'}
                                      </Text>
                                    </div>
                                    <ActionIcon
                                      variant="subtle"
                                      color="gray"
                                      aria-label={`Move ${employee.name} up`}
                                      disabled={index === 0}
                                      onClick={() => move(index, -1)}
                                    >
                                      ↑
                                    </ActionIcon>
                                    <ActionIcon
                                      variant="subtle"
                                      color="gray"
                                      aria-label={`Move ${employee.name} down`}
                                      disabled={index === ordered.length - 1}
                                      onClick={() => move(index, 1)}
                                    >
                                      ↓
                                    </ActionIcon>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </Input.Wrapper>
              </div>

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
              <Text size="sm" c="dimmed" flex="1 1 240px">
                Save a group once — its people in order — then start a schedule from it in Create Schedule.
              </Text>
              <Button leftSection={<PlusIcon width={14} height={14} />} variant="light" onClick={openAdd}>
                New preset
              </Button>
            </Group>

            {remove.error && (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md" withCloseButton onClose={remove.reset} role="alert">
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
                            {departmentLabel(departments, preset) ?? 'Deleted department'}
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
          const { id, name: presetName } = deleting;
          setDeleting(null);
          remove.run(() => onDeletePreset(id)).then((failure) => !failure && notify.success(`${presetName} deleted`));
        }}
      />
    </>
  );
}
