import { useMemo, useState } from 'react';
import { Group, Paper, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { ActivityIcon, MoonIcon, SunIcon, SunriseIcon, SunsetIcon } from '../ShiftCodeManager/Icons';
import {
  buildDateRangeKeys,
  buildTrailingDateKeys,
  evaluateOvertime,
  getCurrentPeriodDateKeys,
  getEmployeeShiftMap,
  summarizeEmployeeWorkload,
} from './employeeScheduleUtils';
import classes from './EmployeeScheduleSummary.module.css';

const TRAILING_WINDOW_DAYS = 30;

const GAUGE_SIZE = 104;
const GAUGE_STROKE = 10;
const GAUGE_RADIUS = (GAUGE_SIZE - GAUGE_STROKE) / 2;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;

/** '2' -> '2', '0.5' -> '0.5' — whole numbers don't need a decimal, weighted ones do. */
const formatWeight = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * A ring for total working days against the period's threshold — the one number that decides
 * whether this employee is at risk of overtime, so it gets the card's single biggest visual
 * instead of sitting flat among the other stats. Color carries the verdict too, not just the
 * number: teal within the limit, orange over it. The ring itself is capped at a full circle even
 * when over, so a big overage still reads as "full", not as an overflow glitch.
 */
function WorkloadGauge({ value, threshold, isOvertime }) {
  const ratio = threshold > 0 ? Math.min(value / threshold, 1) : 0;
  const offset = GAUGE_CIRCUMFERENCE * (1 - ratio);
  const color = isOvertime ? 'orange' : 'teal';

  return (
    <div className={classes.gauge} style={{ width: GAUGE_SIZE, height: GAUGE_SIZE }}>
      <svg width={GAUGE_SIZE} height={GAUGE_SIZE} viewBox={`0 0 ${GAUGE_SIZE} ${GAUGE_SIZE}`}>
        <circle cx={GAUGE_SIZE / 2} cy={GAUGE_SIZE / 2} r={GAUGE_RADIUS} fill="none" strokeWidth={GAUGE_STROKE} className={classes.gaugeTrack} />
        <circle
          cx={GAUGE_SIZE / 2}
          cy={GAUGE_SIZE / 2}
          r={GAUGE_RADIUS}
          fill="none"
          strokeWidth={GAUGE_STROKE}
          strokeLinecap="round"
          strokeDasharray={GAUGE_CIRCUMFERENCE}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${GAUGE_SIZE / 2} ${GAUGE_SIZE / 2})`}
          className={classes.gaugeValueRing}
          style={{ stroke: `var(--mantine-color-${color}-6)` }}
        />
      </svg>
      <div className={classes.gaugeCenter}>
        <span className={classes.gaugeValue}>{formatWeight(value)}</span>
        <span className={classes.gaugeLabel}>of {formatWeight(threshold)}</span>
      </div>
    </div>
  );
}

/**
 * A colored proportion bar for AM/Day/PM/Night shifts, plus a small legend below it — how this
 * employee's time actually splits across the day at a glance, not just three bare counts sitting
 * side by side.
 */
function ShiftSplit({ amCount, dayCount, pmCount, nightCount }) {
  const total = amCount + dayCount + pmCount + nightCount;
  const segments = [
    { key: 'am', label: 'Morning', count: amCount, color: 'yellow', Icon: SunriseIcon },
    { key: 'day', label: 'Day', count: dayCount, color: 'teal', Icon: SunIcon },
    { key: 'pm', label: 'PM', count: pmCount, color: 'orange', Icon: SunsetIcon },
    { key: 'night', label: 'Night', count: nightCount, color: 'indigo', Icon: MoonIcon },
  ];

  return (
    <Stack gap={8} style={{ flex: '1 1 200px', minWidth: 0 }}>
      <div className={classes.splitBar}>
        {total === 0
          ? <div className={classes.splitEmpty} />
          : segments.map(
              (s) =>
                s.count > 0 && (
                  <div
                    key={s.key}
                    className={classes.splitSegment}
                    style={{ flexGrow: s.count, backgroundColor: `var(--mantine-color-${s.color}-5)` }}
                    title={`${s.label}: ${s.count}`}
                  />
                )
            )}
      </div>
      <Group gap="md" wrap="wrap">
        {segments.map((s) => (
          <Group key={s.key} gap={4} wrap="nowrap">
            <s.Icon width={13} height={13} style={{ color: `var(--mantine-color-${s.color}-6)` }} />
            <Text size="xs" c="dimmed">
              {s.label}
            </Text>
            <Text size="xs" fw={700}>
              {s.count}
            </Text>
          </Group>
        ))}
      </Group>
    </Stack>
  );
}

/** One small colored tally pill — incentives used, unpaid leave, holiday duty. */
function TallyPill({ label, value, color }) {
  return (
    <div className={classes.pill} style={{ '--pill-color': `var(--mantine-color-${color}-6)` }}>
      <span className={classes.pillDot} />
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="xs" fw={700}>
        {value}
      </Text>
    </div>
  );
}

/**
 * Read-only summary of an employee's actual assigned schedule — total working days (weighted
 * by each shift's workload value, same as the schedule's own totals), AM/PM/Night shift counts
 * (by each code's `period` tag), and a tally of incentives used, unpaid leave and holiday duty
 * — for the app's current half-month period, a rolling trailing-30-day window, or a custom date
 * range.
 *
 * Overtime is only evaluated for "This period": the threshold (Employee Management >
 * Configuration) is a flat max working days per period, not something that can be prorated to
 * an arbitrary trailing or custom range, so the other two views show a plain total instead of
 * the gauge, and no overtime status line.
 *
 *   <EmployeeScheduleSummary employee={employee} shifts={shifts} shiftCodes={shiftCodes}
 *                             workingDayThresholdPerPeriod={workingDayThresholdPerPeriod} />
 *
 * `employee` is undefined while adding a new employee (no id yet, so no schedule can exist
 * for them) — shown as an empty state rather than hidden, so the two-column layout doesn't
 * shift between add and edit.
 */
export default function EmployeeScheduleSummary({ employee, shifts, shiftCodes, workingDayThresholdPerPeriod }) {
  const [windowMode, setWindowMode] = useState('period');
  const currentPeriodKeys = useMemo(() => getCurrentPeriodDateKeys(), []);
  const [customStart, setCustomStart] = useState(currentPeriodKeys[0]);
  const [customEnd, setCustomEnd] = useState(currentPeriodKeys[currentPeriodKeys.length - 1]);

  const dateKeys = useMemo(() => {
    if (windowMode === 'period') return currentPeriodKeys;
    if (windowMode === 'trailing30') return buildTrailingDateKeys(TRAILING_WINDOW_DAYS);
    return buildDateRangeKeys(customStart, customEnd);
  }, [windowMode, currentPeriodKeys, customStart, customEnd]);

  const summary = useMemo(() => {
    if (!employee) return null;
    const employeeShiftMap = getEmployeeShiftMap(shifts, employee.id);
    return summarizeEmployeeWorkload({ employeeShiftMap, shiftCodes, dateKeys });
  }, [employee, shifts, shiftCodes, dateKeys]);

  // Only "This period" has a meaningful overtime evaluation — the threshold is a flat cap for
  // one period, not a rate that can be scaled to a trailing or custom window.
  const overtime =
    summary && windowMode === 'period'
      ? evaluateOvertime({ totalWorkingDays: summary.totalWorkingDays, thresholdDaysPerPeriod: workingDayThresholdPerPeriod })
      : null;

  // The card's own accent — teal by default, flipping to orange the moment this period is over
  // the limit, so the card itself signals "look here" before anyone reads a single number.
  const accentColor = overtime?.isOvertime ? 'orange' : 'teal';

  return (
    <Paper radius="md" p="lg" className={classes.card} style={{ '--accent-color': `var(--mantine-color-${accentColor}-6)` }}>
      <Stack gap="md">
        <Stack gap={6}>
          <Group gap={6} align="center">
            <ActivityIcon width={15} height={15} className={classes.headerIcon} />
            <Text size="sm" fw={700}>
              Shift summary
            </Text>
          </Group>
          <SegmentedControl
            fullWidth
            size="xs"
            className={classes.windowToggle}
            value={windowMode}
            onChange={setWindowMode}
            data={[
              { label: 'This period', value: 'period' },
              { label: 'Trailing 30 days', value: 'trailing30' },
              { label: 'Custom range', value: 'custom' },
            ]}
          />
        </Stack>

        {windowMode === 'custom' && (
          <Group gap="xs" grow>
            <TextInput
              label="From"
              type="date"
              variant="filled"
              size="xs"
              value={customStart}
              onChange={(e) => setCustomStart(e.currentTarget.value)}
            />
            <TextInput
              label="To"
              type="date"
              variant="filled"
              size="xs"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.currentTarget.value)}
            />
          </Group>
        )}

        {!employee ? (
          <Text size="sm" c="dimmed">
            Save the employee to see their schedule.
          </Text>
        ) : summary.assignedDays === 0 ? (
          <Text size="sm" c="dimmed">
            No shifts scheduled in this window.
          </Text>
        ) : (
          <>
            <Group align="center" justify="center" gap="lg" wrap="wrap">
              {windowMode === 'period' ? (
                <WorkloadGauge value={summary.totalWorkingDays} threshold={workingDayThresholdPerPeriod} isOvertime={overtime?.isOvertime} />
              ) : (
                <Stack gap={0} style={{ flexShrink: 0 }}>
                  <Text size="xs" c="dimmed">
                    Total working days
                  </Text>
                  <span className={classes.plainValue}>{formatWeight(summary.totalWorkingDays)}</span>
                </Stack>
              )}

              <ShiftSplit amCount={summary.amCount} dayCount={summary.dayCount} pmCount={summary.pmCount} nightCount={summary.nightCount} />
            </Group>

            {overtime && (
              <Text size="xs" fw={700} c={overtime.isOvertime ? 'orange' : 'teal'}>
                {overtime.isOvertime
                  ? `Overtime — over the ${formatWeight(overtime.thresholdDays)}-working-day limit for this period.`
                  : `Within the ${formatWeight(overtime.thresholdDays)}-working-day limit for this period.`}
              </Text>
            )}

            <Group gap="xs" wrap="wrap">
              <TallyPill label="Incentives" value={summary.incentiveCount} color="yellow" />
              <TallyPill label="Unpaid leave" value={summary.unpaidCount} color="gray" />
              <TallyPill label="Holiday duty" value={summary.holidayDutyCount} color="grape" />
            </Group>
          </>
        )}
      </Stack>
    </Paper>
  );
}
