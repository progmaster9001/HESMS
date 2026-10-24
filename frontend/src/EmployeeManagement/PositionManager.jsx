import { useState } from 'react';
import { ActionIcon, Badge, Button, Checkbox, Chip, Group, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import { PageBody } from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { notify } from '../components/notify';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getFieldErrors, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { AUTHORITY_LEVELS, departmentSelectData, salaryLabel } from './employeeUtils';
import layout from './ManagerLayout.module.css';
import { StatStrip } from './ManagerParts';

const emptyDraft = (departments) => ({
  name: '',
  suffix: '',
  departmentId: departments[0]?.id ?? '',
  salaryClassificationId: '',
  requiresLicense: false,
  canSign: false,
  authorityLevel: 'level1',
  weekendDays: [],
  weekendShiftCodeId: '',
});

const WEEKEND_LABELS = { sat: 'Sat', sun: 'Sun' };

/**
 * Job titles: each belongs to one department — so the employee form only
 * offers positions from the department already chosen there — and to one
 * salary classification, picked from whatever's set up in the Salaries tab
 * (that's where the actual amount lives, not here). The suffix set here is
 * what Employee Management auto-fills once someone picks that position (and what prints after
 * their name on the schedule). Ticking "can be a signatory" lets employees holding the position be
 * picked to sign printed schedules. "Weekends" gives holders a shift (e.g. OFF) on Saturdays and/or
 * Sundays whenever a schedule is made for them — if it's one of their own shift codes.
 *
 * Every add, edit and delete happens in its own dialog rather than inline.
 */
export default function PositionManager({
  positions,
  departments = [],
  salaryClassifications = [],
  shiftCodes = [],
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
  const [weekendError, setWeekendError] = useState('');
  // Shifts that can fill weekends: any that doesn't use leave credits.
  const shiftCodeById = Object.fromEntries(shiftCodes.map((s) => [s.id, s]));
  const weekendShiftOptions = shiftCodes
    .filter((s) => !s.consumesLeaveCredit)
    .map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));
  const [deleting, setDeleting] = useState(null);
  // onAdd / onSave / onRemove are API calls (promises) — these track them.
  const save = useAsyncAction();
  const remove = useAsyncAction();

  const departmentById = Object.fromEntries(departments.map((d) => [d.id, d]));
  const departmentOptions = departmentSelectData(departments);
  const salaryById = Object.fromEntries(salaryClassifications.map((s) => [s.id, s]));
  const salaryOptions = salaryClassifications.map((s) => ({
    value: s.id,
    label: salaryLabel(s),
  }));

  const isDuplicate = (name, ignoreId) =>
    positions.some((p) => p.id !== ignoreId && p.name.toLowerCase() === name.toLowerCase());

  const openAdd = () => {
    setEditing({ id: null });
    setDraft(emptyDraft(departments));
    setError('');
    setWeekendError('');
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
      authorityLevel: position.authorityLevel ?? 'level1',
      weekendDays: position.weekendDays ?? [],
      weekendShiftCodeId: position.weekendShiftCodeId ?? '',
    });
    setError('');
    setWeekendError('');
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
    if (draft.weekendDays.length > 0 && !draft.weekendShiftCodeId) {
      setWeekendError('Choose the shift for the weekend days.');
      return;
    }
    const weekend = {
      weekendDays: draft.weekendDays,
      weekendShiftCodeId: draft.weekendDays.length > 0 ? draft.weekendShiftCodeId : '',
      authorityLevel: draft.authorityLevel,
    };

    const suffix = draft.suffix.trim();
    const failure = await save.run(() =>
      editing.id === null
        ? onAdd(name, suffix, draft.requiresLicense, draft.departmentId, draft.salaryClassificationId, draft.canSign, weekend)
        : onSave(editing.id, name, suffix, draft.requiresLicense, draft.departmentId, draft.salaryClassificationId, draft.canSign, weekend)
    );
    const weekendFailure = failure && getFieldErrors(failure).weekendShiftCodeId;
    const levelFailure = failure && getFieldErrors(failure).authorityLevel;
    if (weekendFailure) setWeekendError(weekendFailure);
    else if (levelFailure) setError(`Designation level: ${levelFailure}`);
    else if (failure) setError(getSingleFieldError(failure, 'name'));
    else {
      setEditing(null);
      notify.success(`${`${name}`} ${editing.id === null ? 'added' : 'saved'}`);
    }
  };

  // One card per department (in the departments' own order), its positions inside.
  const groups = departmentOptions
    .map((option) => ({ id: option.value, name: departmentById[option.value]?.name ?? option.label, items: positions.filter((p) => p.departmentId === option.value) }))
    .filter((group) => group.items.length > 0);
  const homeless = positions.filter((p) => !departmentById[p.departmentId]);
  if (homeless.length > 0) groups.push({ id: 'none', name: 'No department', items: homeless });

  const counts = new Map(positions.map((p) => [p.id, usageCount(p)]));
  const filled = positions.filter((p) => counts.get(p.id) > 0).length;
  const stats = [
    { label: 'Positions', value: positions.length, note: `across ${groups.length} department${groups.length === 1 ? '' : 's'}`, color: 'var(--mantine-color-blue-6)' },
    { label: 'Filled', value: filled, note: 'held by at least one employee', color: 'var(--mantine-color-teal-6)' },
    { label: 'Vacant', value: positions.length - filled, note: 'nobody holds them yet', color: 'var(--mantine-color-orange-6)' },
    { label: 'Signatories', value: positions.filter((p) => p.canSign).length, note: 'can sign schedules', color: 'var(--mantine-color-grape-6)' },
    { label: 'PRC required', value: positions.filter((p) => p.requiresLicense).length, note: 'need a valid license', color: 'var(--mantine-color-red-6)' },
  ];

  const renderPosition = (position) => {
    const count = counts.get(position.id);
    return (
      <div key={position.id} className={layout.row}>
        <div className={layout.rowMain}>
          <Text size="sm" fw={600} truncate>
            {position.name}
          </Text>
          {position.suffix && (
            <Badge variant="outline" color="gray" size="xs" radius="sm" tt="none">
              {position.suffix}
            </Badge>
          )}
          {position.authorityLevel && position.authorityLevel !== 'level1' && (
            <Badge variant="light" color="blue" size="xs" radius="sm" tt="none">
              {AUTHORITY_LEVELS.find((l) => l.value === position.authorityLevel)?.label}
            </Badge>
          )}
          {position.canSign && (
            <Badge variant="light" color="grape" size="xs" radius="sm" tt="none">
              Signatory
            </Badge>
          )}
          {position.requiresLicense && (
            <Badge variant="light" color="orange" size="xs" radius="sm" tt="none">
              PRC
            </Badge>
          )}
          {position.weekendDays?.length > 0 && shiftCodeById[position.weekendShiftCodeId] && (
            <Badge variant="light" color="indigo" size="xs" radius="sm" tt="none">
              {position.weekendDays.map((d) => WEEKEND_LABELS[d]).join(' & ')}: {shiftCodeById[position.weekendShiftCodeId].code}
            </Badge>
          )}
          {salaryById[position.salaryClassificationId] && (
            <Badge variant="light" color="teal" size="xs" radius="sm" tt="none">
              {salaryById[position.salaryClassificationId].name}
            </Badge>
          )}
        </div>
        <Text size="xs" c={count ? undefined : 'dimmed'} fw={count ? 600 : 400} style={{ flexShrink: 0 }}>
          {count === 0 ? 'Vacant' : `${count} ${count === 1 ? 'employee' : 'employees'}`}
        </Text>
        <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
          {allowEdit && (
            <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${position.name}`} onClick={() => openEdit(position)}>
              ✎
            </ActionIcon>
          )}
          {allowDelete && (
            <Tooltip label={count > 0 ? 'Reassign these employees first' : `Delete ${position.name}`} position="left" withArrow disabled={count === 0}>
              <ActionIcon variant="subtle" color="red" disabled={count > 0} aria-label={`Delete ${position.name}`} onClick={() => setDeleting(position)}>
                ✕
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title="Positions"
        description={
          departments.length === 0 && allowAdd
            ? 'Add a department first — positions need one to belong to.'
            : 'Each belongs to one department and one salary classification — set what a classification pays on the Salaries page.'
        }
        actions={
          allowAdd && (
            <Button leftSection={<PlusIcon width={14} height={14} />} onClick={openAdd} disabled={departments.length === 0}>
              Add position
            </Button>
          )
        }
        sticky
      />
      <PageBody className={layout.page}>

        <StatStrip stats={stats} />

        {positions.length === 0 ? (
          <div className={layout.empty}>Nothing here yet.</div>
        ) : (
          <div className={layout.columns}>
            {groups.map((group) => {
              const people = group.items.reduce((sum, p) => sum + counts.get(p.id), 0);
              return (
                <div key={group.id} className={layout.card}>
                  <div className={layout.cardHead}>
                    <div className={layout.cardTitle}>
                      <Text fw={700} truncate>
                        {group.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {group.items.length} position{group.items.length === 1 ? '' : 's'} · {people} employee{people === 1 ? '' : 's'}
                      </Text>
                    </div>
                  </div>
                  <div className={layout.rows}>{group.items.map(renderPosition)}</div>
                </div>
              );
            })}
          </div>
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
                label="Designation level"
                variant="filled"
                data={AUTHORITY_LEVELS}
                value={draft.authorityLevel}
                onChange={(value) => value !== null && setDraft((d) => ({ ...d, authorityLevel: value }))}
                allowDeselect={false}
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
                label="Licensed position (PRC license number and validity)"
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
              <div>
                <Text size="sm" fw={500}>
                  Weekends
                </Text>
                <Text size="xs" c="dimmed" mb={6}>
                  When a schedule is made, employees with this position get this shift on these days (if it's one of
                  their shift codes). They can still be changed on the schedule.
                </Text>
                <Group gap="sm" align="flex-start" wrap="nowrap">
                  <Chip.Group
                    multiple
                    value={draft.weekendDays}
                    onChange={(weekendDays) => {
                      setDraft((d) => ({ ...d, weekendDays: ['sat', 'sun'].filter((day) => weekendDays.includes(day)) }));
                      setWeekendError('');
                    }}
                  >
                    <Group gap={6} wrap="nowrap" mt={6}>
                      <Chip value="sat" size="sm" variant="light">
                        Saturday
                      </Chip>
                      <Chip value="sun" size="sm" variant="light">
                        Sunday
                      </Chip>
                    </Group>
                  </Chip.Group>
                  <Select
                    aria-label="Weekend shift"
                    placeholder={draft.weekendDays.length ? 'Choose a shift' : 'Pick the days first'}
                    variant="filled"
                    data={weekendShiftOptions}
                    value={draft.weekendShiftCodeId || null}
                    onChange={(value) => {
                      setDraft((d) => ({ ...d, weekendShiftCodeId: value ?? '' }));
                      setWeekendError('');
                    }}
                    disabled={draft.weekendDays.length === 0}
                    error={weekendError || undefined}
                    searchable
                    clearable
                    flex={1}
                  />
                </Group>
              </div>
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
