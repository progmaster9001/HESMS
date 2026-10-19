import { useState } from 'react';
import { Alert, Button, Group, Input, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { isStatusSchedulable } from '../EmployeeManagement/employeeUtils';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import DepartmentPicker from './DepartmentPicker';
import EmployeePicker from './EmployeePicker';
import SignatoryPicker from './SignatoryPicker';
import { MONTHS } from './scheduleConfig';
import {
  assignedElsewhereIds,
  departmentScopeIds,
  getDaysInMonth,
  isSignatoryEligible,
  scheduleContaining,
  schedulesForPeriod, byAuthority,
  coveredDepartmentIds,
  departmentFields,
  departmentLabel,
  pickedDepartmentIds,
  pickedDepartmentsName,
  inScheduleScope,
  sharedPositionNames } from './scheduleUtils';
import { blankSignatoryPosition } from './printUtilsProperties';
import classes from './CreateScheduleForm.module.css';

/**
 * Picks a department + month/year/period to open in the schedule table, plus who from that
 * department should be in it and an optional name for it. Submitting creates a new schedule
 * record (see ScheduleBrowser's handleCreateSchedule) and clears out whatever shift data already
 * existed for this exact department/period's candidates — a "created" schedule starts blank, not
 * carrying over an old draft or another schedule's data.
 *
 * Every employee currently in the chosen department whose status is schedulable (the Status tab's
 * "included in scheduling" setting) is offered — for a main department ("whole
 * department"), that includes its sub-departments' staff too, each tagged with their own
 * sub-department. Anyone already in a *different* schedule this period (see scheduleUtils.js's
 * assignedElsewhereIds) can't be picked here too — concurrent schedules never share a person —
 * so they're shown locked out, tagged with which schedule already has them, and sorted to the
 * bottom. Everyone else is pre-checked (uncheck anyone not needed this period); submitting is
 * disabled until at least one of them is actually checked, since a schedule with nobody newly in
 * it isn't one worth creating.
 *
 * Also picks who signs the printout — employees from the department, as many as Print Settings
 * leaves for each schedule (see SignatoryPicker.jsx); its standing signatories and the approver
 * follow on every schedule. Saved on the schedule as
 * `signatoryIds`.
 *
 * Optionally starts from a preset (see PresetsDialog.jsx): choosing one switches to its
 * department and pre-checks just its employees (whoever of them is still available) and its signatories, and a blank
 * schedule name falls back to the preset's name. Picking a department by hand drops the preset.
 */
export default function CreateScheduleForm({
  departments,
  employees: allEmployees,
  positions = [],
  statuses = [],
  schedules,
  presets = {},
  selectableIds = null,
  initialYear,
  initialMonth,
  initialPeriod,
  onSave,
  onCancel,
}) {
  // The departments picked (see DepartmentPicker.jsx): one, or several sub-departments of one.
  // A user limited to one department (Users page) starts with it chosen. Their reach is that
  // department plus its sub-departments: the one they can pick whose parent they can't.
  const [departmentIds, setDepartmentIds] = useState(() => {
    if (!selectableIds) return [];
    const roots = departments.filter((d) => selectableIds.has(d.id) && !(d.parentId && selectableIds.has(d.parentId)));
    return roots.length === 1 ? [roots[0].id] : [];
  });
  const { departmentId } = departmentFields(departments, departmentIds);
  const [presetId, setPresetId] = useState(null);
  // The employees (ids, in the order picked) who sign the printout — see SignatoryPicker.jsx.
  const [signatoryIds, setSignatoryIds] = useState([]);
  // Fixed to the month being browsed (this form only mounts while the dialog is open).
  const year = initialYear;
  const month = initialMonth;
  // The half the browser shows (`initialPeriod`), or today's.
  const [period, setPeriod] = useState(initialPeriod ?? (new Date().getDate() <= 15 ? 1 : 2));
  // The name typed (`nameTouched`), or else the one it starts with: the preset's or department's,
  // numbered when this half already has it ("Accounting 2").
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [error, setError] = useState('');
  // What the API rejected on submit: field messages, and anything not tied to the name field.
  const [serverErrors, setServerErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Employees whose status is set to not be included in scheduling (Status tab — e.g. Resigned)
  // are never offered, anywhere in this dialog.
  const employees = allEmployees.filter((e) => isStatusSchedulable(statuses, e.status));

  const departmentsName = pickedDepartmentsName(departments, departmentIds);
  const daysInMonth = getDaysInMonth(year, month);
  const periodOptions = [
    { value: '1', label: '1st Half · 1–15' },
    { value: '2', label: `2nd Half · 16–${daysInMonth}` },
  ];

  const departmentName = (id) => departments.find((d) => d.id === id)?.name;
  const usablePresets = Object.values(presets).filter((p) => departments.some((d) => d.id === p.departmentId));
  const preset = presetId ? presets[presetId] : null;
  const presetOptions = usablePresets.map((p) => ({ value: p.id, label: `${p.name} — ${departmentLabel(departments, p)}` }));

  // Everyone in the chosen department — and, for a main department ("whole department"), in any
  // of its sub-departments too — or in the chosen sub-departments; and, from any department, the
  // holders of a position shared with them (Positions: several departments).
  const scopeIds = departmentIds.length === 1 ? departmentScopeIds(departments, departmentId) : departmentIds;
  const shared = sharedPositionNames(positions, scopeIds);
  const departmentMembers = departmentId ? employees.filter((e) => inScheduleScope(e, scopeIds, shared)) : [];
  const elsewhereIds = departmentId ? assignedElsewhereIds(schedules, year, month, period) : new Set();
  const availableMembers = departmentMembers.filter((e) => !elsewhereIds.has(e.id));

  // Candidates worth deciding on (not already claimed elsewhere) come first; the ones already in
  // another schedule this period are locked out entirely and pushed to the bottom, tagged with
  // which schedule already has them. Each part by designation level, then department, then
  // position, then ID number.
  const candidates = byAuthority(departmentMembers, positions, departments)
    .map((employee) => {
      const elsewhereSchedule = scheduleContaining(schedules, year, month, period, employee.id);
      return { employee, lockedLabel: elsewhereSchedule ? `In "${elsewhereSchedule.name}"` : undefined };
    })
    .sort((a, b) => Number(Boolean(a.lockedLabel)) - Number(Boolean(b.lockedLabel)));

  // What gets pre-checked for a department: everyone available in it (another department's holders
  // of a shared position are listed but left to tick) — or, when a preset is chosen, just the
  // available ones in it.
  const defaultSelection = (members, forPreset) =>
    new Set(
      members
        .filter((e) => (forPreset ? forPreset.employeeIds.includes(e.id) : scopeIds.includes(e.departmentId)))
        .map((e) => e.id)
    );

  // Whenever the department or the period being targeted changes, the set of people who are
  // actually available changes too — re-sync the default selection (the "adjust state during
  // render" pattern) rather than leaving stale ids selected from a different department/period,
  // or missing ones newly available. A deliberate uncheck is only preserved within the same key.
  const selectionKey = `${departmentIds.join(',')}|${year}|${month}|${period}`;
  const [loadedSelectionKey, setLoadedSelectionKey] = useState(selectionKey);
  if (selectionKey !== loadedSelectionKey) {
    setLoadedSelectionKey(selectionKey);
    setSelectedIds(defaultSelection(availableMembers, preset));
  }

  const chooseDepartment = (value) => {
    setDepartmentIds(value);
    setPresetId(null);
    setSignatoryIds([]); // they're picked from the department, so a new one starts clean
    setError('');
  };

  const choosePreset = (value) => {
    const chosen = value ? presets[value] : null;
    setPresetId(value);
    if (!chosen) return;
    setDepartmentIds(pickedDepartmentIds(chosen));
    setError('');
    // Same department as before doesn't change the selection key, so apply the preset directly too.
    const scope = coveredDepartmentIds(departments, chosen);
    const sharedThere = sharedPositionNames(positions, scope);
    const elsewhere = assignedElsewhereIds(schedules, year, month, period);
    const members = employees.filter((e) => inScheduleScope(e, scope, sharedThere) && !elsewhere.has(e.id));
    setSelectedIds(defaultSelection(members, chosen));
    // The preset's signatories, minus anyone no longer in this department (or no longer schedulable);
    // its blank names stay.
    const inScope = employees
      .filter((e) => inScheduleScope(e, scope, sharedThere) && isSignatoryEligible(positions, e))
      .map((e) => e.id);
    setSignatoryIds((chosen.signatoryIds ?? []).filter((id) => blankSignatoryPosition(id) !== null || inScope.includes(id)));
  };

  // A name is unique within its period (same year, month and half-month), case and spacing aside —
  // it's how schedules are told apart in that period's list. Other periods may reuse it. One this
  // half already has gets the next free number: "Accounting" → "Accounting 2" (→ "Accounting 3").
  const namesThisHalf = new Set(schedulesForPeriod(schedules ?? {}, year, month, period).map((s) => (s.name ?? '').trim().toLowerCase()));
  const freeName = (wanted) => {
    const text = wanted.trim();
    if (!text || !namesThisHalf.has(text.toLowerCase())) return text;
    const base = text.replace(/\s+\d+$/, '');
    let n = 2;
    while (namesThisHalf.has(`${base} ${n}`.toLowerCase())) n += 1;
    return `${base} ${n}`;
  };
  const shownName = nameTouched ? name : freeName(preset?.name || departmentsName);
  // A taken name typed in is numbered as the field is left (and on Create, whatever it says).
  const finishName = () => {
    if (!name.trim()) setNameTouched(false);
    else setName(freeName(name));
  };
  const effectiveName = freeName(shownName) || departmentsName;

  // Nothing to create if there's no department, the name is taken, or nobody actually-available is
  // checked — a schedule that would add no one new (everyone eligible left unchecked) isn't worth making.
  const canSubmit = Boolean(departmentId) && [...selectedIds].some((id) => !elsewhereIds.has(id));

  // `onSave` is an API call. The checks above give instant feedback; the server re-checks (a name
  // or employee someone else claimed meanwhile) and its messages show here.
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!departmentId) {
      setError('Choose a department');
      return;
    }
    if (!canSubmit) return;
    setSubmitting(true);
    setServerErrors({});
    setSubmitError('');
    try {
      await submitSchedule();
    } catch (failure) {
      setSubmitting(false);
      const fields = getFieldErrors(failure);
      setServerErrors(fields);
      const otherFields = Object.entries(fields).filter(([field]) => field !== 'name');
      if (Object.keys(fields).length === 0) setSubmitError(getErrorMessage(failure));
      else if (otherFields.length > 0) setSubmitError(otherFields.map(([, message]) => message).join(' '));
    }
  };

  const submitSchedule = () =>
    onSave({
      ...departmentFields(departments, departmentIds),
      year,
      month,
      period,
      name: effectiveName,
      // The roster starts in the list's order: designation level (Head, Unit Head, Level II, Level I), then
      // department, then position, then ID number.
      employeeIds: byAuthority(availableMembers.filter((e) => selectedIds.has(e.id)), positions, departments).map((e) => e.id),
      signatoryIds: signatoryIds.filter(
        (id) => blankSignatoryPosition(id) !== null || departmentMembers.some((e) => e.id === id && isSignatoryEligible(positions, e))
      ),
      // Every available candidate considered, not just the chosen ones — the API clears this
      // department/period's pre-existing shift data for all of them, so someone deliberately
      // left unchecked doesn't quietly reappear through their own old, uncleared data.
      candidateIds: availableMembers.map((e) => e.id),
    });

  return (
    <form onSubmit={handleSubmit} noValidate className={classes.form}>
      <Stack gap="lg" className={classes.formStack}>
        {/* A wide dialog with a single narrow column of fields would just leave the rest of it
            empty, so the fields and the employee picker sit side by side instead — the same
            flex-wrap-by-container-width convention used in EmployeeForm.jsx, so it still stacks
            cleanly on a narrower container instead of relying on a viewport breakpoint. */}
        <Group align="stretch" gap="xl" wrap="wrap" className={classes.columns}>
          <Stack gap="md" className={classes.formColumn}>
            {/* The month/year are whichever is being browsed; only the half of it is chosen here.
                It comes first because who's available (and so who's locked out) depends on it. */}
            <div className={classes.periodBox}>
              <div>
                <Text size="xs" fw={700} tt="uppercase" c="teal.8" className={classes.periodLabel}>
                  Half
                </Text>
                <Text fw={700} size="md">
                  {MONTHS[month]} {year}
                </Text>
              </div>
              <SegmentedControl
                size="sm"
                radius="md"
                color="teal"
                aria-label="Half"
                data={periodOptions}
                value={String(period)}
                onChange={(value) => setPeriod(Number(value))}
                className={classes.periodSwitch}
              />
            </div>

            <TextInput
              label="Schedule name"
              placeholder={preset?.name || departmentsName || 'Defaults to the department name'}
              variant="filled"
              data-autofocus
              error={serverErrors.name}
              value={shownName}
              onChange={(e) => {
                setName(e.currentTarget.value);
                setNameTouched(true);
              }}
              onBlur={finishName}
            />

            {usablePresets.length > 0 && (
              <Select
                label="Preset"
                placeholder="Start from a saved preset"
                description="Optional — fills in the department and who's in it."
                variant="filled"
                data={presetOptions}
                value={presetId}
                onChange={choosePreset}
                clearable
              />
            )}

            <Input.Wrapper label="Department" error={error}>
              <DepartmentPicker
                departments={departments}
                employees={employees}
                value={departmentIds}
                onChange={chooseDepartment}
                selectableIds={selectableIds}
              />
            </Input.Wrapper>

            {departmentId && departmentMembers.length > 0 && (
              <SignatoryPicker members={departmentMembers} positions={positions} value={signatoryIds} onChange={setSignatoryIds} />
            )}
          </Stack>

          {/* Always shown (the dialog opens at full size); until a department is chosen it says so. */}
          <Input.Wrapper label="Who's in this schedule" className={classes.employeeColumn}>
            {!departmentId ? (
              <div className={classes.employeePlaceholder}>
                <Text size="sm" fw={600}>
                  Select a department first
                </Text>
                <Text size="xs" c="dimmed">
                  Its employees are listed here to choose from.
                </Text>
              </div>
            ) : departmentMembers.length === 0 ? (
                <Text size="sm" c="dimmed" mt={4}>
                  Nobody's assigned to this department yet.
                </Text>
              ) : (
                <EmployeePicker
                  key={departmentIds.join(',')}
                  candidates={candidates}
                  selectedIds={selectedIds}
                  onSelectedIdsChange={setSelectedIds}
                  departmentId={departmentId}
                  departmentName={departmentName}
                />
              )}
          </Input.Wrapper>
        </Group>

        {submitError && (
          <Alert color="red" variant="light" radius="md" role="alert">
            {submitError}
          </Alert>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit} loading={submitting}>
            Create schedule
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
