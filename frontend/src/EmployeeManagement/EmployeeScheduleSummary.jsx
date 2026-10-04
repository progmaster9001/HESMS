import { Group, Paper, Stack, Text } from '@mantine/core';
import { ActivityIcon, MoonIcon, SunIcon, SunriseIcon, SunsetIcon } from '../ShiftCodeManager/Icons';
import { buildDays } from '../ScheduleTable/scheduleUtils';
import { evaluateOvertime, getEmployeeShiftMap, summarizeEmployeeWorkload } from './employeeScheduleUtils';
import classes from './EmployeeScheduleSummary.module.css';

const GAUGE_SIZE = 92;
const GAUGE_STROKE = 9;
const GAUGE_RADIUS = (GAUGE_SIZE - GAUGE_STROKE) / 2;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2' -> '2', '0.5' -> '0.5' — whole numbers don't need a decimal, weighted ones do. */
const formatWeight = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * A ring for one schedule period's working days against the per-period limit — the number that
 * decides whether this employee is at risk of overtime. Color carries the verdict too, not just
 * the number: teal within the limit, orange over it. The ring itself is capped at a full circle
 * even when over, so a big overage still reads as "full", not as an overflow glitch. `caption`
 * names the period under it ("Oct 1–15").
 */
function WorkloadGauge({ value, threshold, isOvertime, caption }) {
  const ratio = threshold > 0 ? Math.min(value / threshold, 1) : 0;
  const offset = GAUGE_CIRCUMFERENCE * (1 - ratio);
  const color = isOvertime ? 'orange' : 'teal';

  return (
    <Stack gap={4} align="center" style={{ flexShrink: 0 }}>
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
      <Text size="xs" fw={600} c={isOvertime ? 'orange' : 'dimmed'}>
        {caption}
      </Text>
    </Stack>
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
    <Stack gap={8} style={{ minWidth: 0 }}>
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
 * Read-only summary of an employee's assigned schedule for one month — the month picked on the
 * Attendance tab (`year`, `month` 0–11). Working days (weighted by each shift's workload value,
 * same as the schedule's own totals) are shown per schedule period, 1–15 and 16–end, each against
 * the per-period limit (Employee Management › Configuration), since that's what the limit applies
 * to; then the month's AM / Day / PM / Night split (by each code's `period` tag) and a tally of
 * incentives used, unpaid leave and holiday duty.
 *
 *   <EmployeeScheduleSummary employee={employee} shifts={shifts} shiftCodes={shiftCodes}
 *                             year={2026} month={9} workingDayThresholdPerPeriod={11} />
 */
export default function EmployeeScheduleSummary({ employee, shifts, shiftCodes, year, month, workingDayThresholdPerPeriod }) {
  const employeeShiftMap = getEmployeeShiftMap(shifts, employee.id);
  const halves = [1, 2].map((period) => {
    const days = buildDays(year, month, period);
    const summary = summarizeEmployeeWorkload({ employeeShiftMap, shiftCodes, dateKeys: days.map((d) => d.key) });
    const overtime = evaluateOvertime({ totalWorkingDays: summary.totalWorkingDays, thresholdDaysPerPeriod: workingDayThresholdPerPeriod });
    return { summary, overtime, caption: `${MONTH_SHORT[month]} ${days[0].day}–${days[days.length - 1].day}` };
  });
  const monthSummary = summarizeEmployeeWorkload({
    employeeShiftMap,
    shiftCodes,
    dateKeys: [1, 2].flatMap((period) => buildDays(year, month, period).map((d) => d.key)),
  });
  const over = halves.filter((h) => h.overtime.isOvertime);

  // The card's own accent — teal by default, orange when either period is over the limit, so the
  // card itself signals "look here" before anyone reads a single number.
  const accentColor = over.length ? 'orange' : 'teal';

  return (
    <Paper radius="md" p="lg" className={classes.card} style={{ '--accent-color': `var(--mantine-color-${accentColor}-6)` }}>
      <Stack gap="md">
        <div>
          <Group gap={6} align="center">
            <ActivityIcon width={15} height={15} className={classes.headerIcon} />
            <Text size="sm" fw={700}>
              Shift summary
            </Text>
          </Group>
          <Text size="xs" c="dimmed">
            {formatWeight(monthSummary.totalWorkingDays)} working days in {MONTH_SHORT[month]} {year}, by schedule period
          </Text>
        </div>

        {monthSummary.assignedDays === 0 ? (
          <Text size="sm" c="dimmed">
            No shifts scheduled this month.
          </Text>
        ) : (
          <>
            <Group justify="center" gap="xl" wrap="wrap">
              {halves.map((h) => (
                <WorkloadGauge
                  key={h.caption}
                  value={h.summary.totalWorkingDays}
                  threshold={workingDayThresholdPerPeriod}
                  isOvertime={h.overtime.isOvertime}
                  caption={h.caption}
                />
              ))}
            </Group>

            <Text size="xs" fw={700} c={over.length ? 'orange' : 'teal'}>
              {over.length
                ? `Overtime in ${over.map((h) => h.caption).join(' and ')} — over the ${formatWeight(workingDayThresholdPerPeriod)}-working-day limit per period.`
                : `Within the ${formatWeight(workingDayThresholdPerPeriod)}-working-day limit in both periods.`}
            </Text>

            <ShiftSplit
              amCount={monthSummary.amCount}
              dayCount={monthSummary.dayCount}
              pmCount={monthSummary.pmCount}
              nightCount={monthSummary.nightCount}
            />

            <Group gap="xs" wrap="wrap">
              <TallyPill label="Incentives" value={monthSummary.incentiveCount} color="yellow" />
              <TallyPill label="Unpaid leave" value={monthSummary.unpaidCount} color="gray" />
              <TallyPill label="Holiday duty" value={monthSummary.holidayDutyCount} color="grape" />
            </Group>
          </>
        )}
      </Stack>
    </Paper>
  );
}
