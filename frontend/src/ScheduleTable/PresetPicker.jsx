import { useState } from 'react';
import { Alert, Button, Input, SegmentedControl, Text } from '@mantine/core';
import { usePrintSettings } from '../hooks/useSettings';
import { getErrorMessage } from '../utils/apiErrors';
import { presetSchedule } from './presetSchedule';
import { blankSignatoryPosition, signatoryLabel } from './printUtilsProperties';
import { MONTHS } from './scheduleConfig';
import { departmentLabel, getDaysInMonth } from './scheduleUtils';
import classes from './CreateScheduleForm.module.css';

/**
 * Create Schedule's first step: the presets this user may use (their departments' — see
 * ScheduleBrowser's scopedPresets), for the half picked at the top. A preset's Create button makes
 * its schedule straight away (`onCreate(fields)`, a promise — see presetSchedule.js for what it
 * holds); clicking the rest of its row shows what that schedule would be, read-only, in the box
 * below: its name, department, signatories and employees in the preset's order (anyone who can't
 * be on it this half marked, and why). "Create new schedule" goes on to the usual form (`onNew`).
 *
 *   <PresetPicker presets={[…]} departments={…} employees={…} statuses={…} positions={…} schedules={…}
 *                 year={2026} month={9} initialPeriod={2} onCreate={…} onNew={…} onCancel={…} />
 */
export default function PresetPicker({ presets, departments, employees, statuses, positions, schedules, year, month, initialPeriod, onCreate, onNew, onCancel }) {
  const { settings } = usePrintSettings();
  const [period, setPeriod] = useState(initialPeriod ?? (new Date().getDate() <= 15 ? 1 : 2));
  const [selectedId, setSelectedId] = useState(null);
  const [creatingId, setCreatingId] = useState(null);
  const [error, setError] = useState('');

  const daysInMonth = getDaysInMonth(year, month);
  const halfLabel = period === 1 ? `${MONTHS[month].slice(0, 3)} 1–15` : `${MONTHS[month].slice(0, 3)} 16–${daysInMonth}`;
  const planOf = (preset) => presetSchedule({ preset, departments, employees, statuses, positions, schedules, year, month, period });
  const selected = presets.find((p) => p.id === selectedId) ?? null;
  const plan = selected ? planOf(selected) : null;
  const nameOf = (id) => {
    const position = blankSignatoryPosition(id);
    if (position !== null) return `Blank name — ${position}`;
    const employee = employees.find((e) => e.id === id);
    return employee ? `${employee.name}${employee.position ? ` — ${employee.position}` : ''}` : null;
  };

  const create = async (preset) => {
    setError('');
    setCreatingId(preset.id);
    try {
      await onCreate(planOf(preset).fields);
    } catch (failure) {
      setError(getErrorMessage(failure));
      setCreatingId(null);
    }
  };

  return (
    <div className={classes.picker}>
      <div className={classes.pickerTop}>
        <Input.Wrapper label={`Half · ${MONTHS[month]} ${year}`} className={classes.periodField}>
          <SegmentedControl
            size="sm"
            radius="md"
            color="teal"
            aria-label="Half"
            data={[
              { value: '1', label: '1st Half · 1–15' },
              { value: '2', label: `2nd Half · 16–${daysInMonth}` },
            ]}
            value={String(period)}
            onChange={(value) => setPeriod(Number(value))}
            fullWidth
            classNames={{ root: classes.periodSwitch, label: classes.periodSwitchLabel }}
          />
        </Input.Wrapper>
        <Text size="sm" c="dimmed" className={classes.pickerHint}>
          Start from a preset — Create makes its schedule for this half — or create a new one.
        </Text>
      </div>

      {error && (
        <Alert color="red" variant="light" radius="md" role="alert" withCloseButton onClose={() => setError('')}>
          Not created: {error}
        </Alert>
      )}

      <Input.Wrapper label="Presets" className={classes.presetListWrap}>
        {presets.length === 0 ? (
          <Text size="sm" c="dimmed" className={classes.presetEmpty}>
            No presets yet. Save one with the Preset button, or create a new schedule below.
          </Text>
        ) : (
          <div className={classes.presetList}>
            {presets.map((preset) => {
              const presetPlan = planOf(preset);
              const included = presetPlan.fields.employeeIds.length;
              const leftOut = presetPlan.rows.length - included;
              return (
                <div key={preset.id} className={classes.presetRow} data-selected={preset.id === selectedId || undefined}>
                  <button
                    type="button"
                    className={classes.presetRowMain}
                    aria-pressed={preset.id === selectedId}
                    onClick={() => setSelectedId(preset.id)}
                  >
                    <span className={classes.presetName}>{preset.name}</span>
                    <span className={classes.presetMeta}>
                      {departmentLabel(departments, preset)} · {included} {included === 1 ? 'employee' : 'employees'}
                      {leftOut > 0 && <span className={classes.presetLeftOut}> · {leftOut} left out this half</span>}
                    </span>
                  </button>
                  <Button
                    size="xs"
                    onClick={() => create(preset)}
                    loading={creatingId === preset.id}
                    disabled={included === 0 || (creatingId !== null && creatingId !== preset.id)}
                    title={included === 0 ? 'Nobody in it is free this half' : `Create "${presetPlan.name}" for ${halfLabel}`}
                  >
                    Create
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Input.Wrapper>

      {/* The selected preset's schedule, read-only: what Create would make for this half. */}
      <Input.Wrapper label="Preset details" className={classes.presetDetailsWrap}>
        <div className={classes.presetDetails} aria-live="polite">
          {!plan ? (
            <Text size="sm" c="dimmed">
              Select a preset above to see its details.
            </Text>
          ) : (
            <dl className={classes.detailList}>
              <dt>Schedule name</dt>
              <dd>{plan.name}</dd>
              <dt>Department</dt>
              <dd>{departmentLabel(departments, selected)}</dd>
              <dt>Half</dt>
              <dd>
                {halfLabel}, {year}
              </dd>
              <dt>Signatories</dt>
              <dd>
                {plan.signatoryIds.length === 0 ? (
                  'None'
                ) : (
                  <ol className={classes.plainList}>
                    {plan.signatoryIds.map((id, index) => (
                      <li key={id}>
                        {signatoryLabel(settings, index)} {nameOf(id) ?? 'Someone no longer on record'}
                      </li>
                    ))}
                  </ol>
                )}
              </dd>
              <dt>Employees</dt>
              <dd>
                {plan.rows.length === 0 ? (
                  'None'
                ) : (
                  <ol className={classes.plainList}>
                    {plan.rows.map(({ employee, reason }) => (
                      <li key={employee.id} data-left-out={reason ? true : undefined}>
                        {employee.name}
                        {employee.position && ` — ${employee.position}`}
                        {reason && <span className={classes.leftOutNote}> · left out: {reason}</span>}
                      </li>
                    ))}
                  </ol>
                )}
              </dd>
            </dl>
          )}
        </div>
      </Input.Wrapper>

      <div className={classes.pickerFooter}>
        <Button variant="default" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="default" onClick={onNew}>
          Create new schedule
        </Button>
      </div>
    </div>
  );
}
