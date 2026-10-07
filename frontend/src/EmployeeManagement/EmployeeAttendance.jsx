import { useState } from 'react';
import { BarChart, DonutChart } from '@mantine/charts';
import { ActionIcon, Alert, Badge, Group, Loader, Paper, ScrollArea, SegmentedControl, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Bar, CartesianGrid, Cell, ComposedChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChartBox, ChartKey, LegendList } from '../Home/charts/ChartParts';
import { COUNT_AXIS, SLIM_BARS } from '../Home/charts/chartConfig';
import { useEmployeeAttendance } from '../hooks/useAttendance';
import { toDateKey } from '../ScheduleTable/scheduleUtils';
import { getErrorMessage } from '../utils/apiErrors';
import {
  COUNTED,
  DAY_STATUSES,
  arrivalHistogram,
  buildAttendanceDays,
  clockLabel,
  durationLabel,
  monthDays,
  punchKey,
  summarizeAttendance,
  verifyMethod,
} from './attendanceUtils';
import EmployeeScheduleSummary from './EmployeeScheduleSummary';
import { getEmployeeShiftMap } from './employeeScheduleUtils';
import classes from './EmployeeAttendance.module.css';

const TREND_MONTHS = 6;
const MONTHS_AHEAD = 12;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const ChevronIcon = ({ direction }) => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={direction === 'left' ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
  </svg>
);

const addMonths = ({ year, month }, n) => {
  const d = new Date(year, month + n, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
};
const lastDayKey = ({ year, month }) => toDateKey(year, month, new Date(year, month + 1, 0).getDate());
const dayAfter = (key) => {
  const d = new Date(`${key}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return toDateKey(d.getFullYear(), d.getMonth(), d.getDate());
};
/**
 * Which days of the month are shown: a schedule period — the 1st (days 1–15) or the 2nd (16 to the
 * end) — or the whole month. Opens on the period today is in.
 */
const currentPeriod = (date) => (date.getDate() <= 15 ? '1' : '2');
const periodKeys = ({ year, month }, period) => {
  const keys = monthDays(year, month);
  if (period === '1') return keys.slice(0, 15);
  if (period === '2') return keys.slice(15);
  return keys;
};
const SHORT_MONTH = (month) => MONTH_NAMES[month].slice(0, 3);
/** "Oct 1–15", "Oct 16–31" or "October". */
const spanLabel = ({ year, month }, period) => {
  const keys = periodKeys({ year, month }, period);
  if (period === 'month') return MONTH_NAMES[month];
  return `${SHORT_MONTH(month)} ${Number(keys[0].slice(8))}–${Number(keys[keys.length - 1].slice(8))}`;
};

const percent = (ratio) => (ratio === null ? '—' : `${Math.round(ratio * 100)}%`);

/**
 * The employee page's "Attendance & shifts" tab: their biometric (fingerprint or face) punches for a
 * schedule period — the 1st (1–15) or 2nd (16–end), the one today is in to start with — or the whole
 * month, read against their schedule: totals, a day-by-day picture of scheduled vs. actual times,
 * punctuality, minutes late or short, how early they tend to arrive, the last six months, and every
 * punch — next to the workload summary (EmployeeScheduleSummary). Punches are fetched for the month
 * and the five before it (the trend) and refetched when new ones arrive.
 */
export default function EmployeeAttendance({ employee, shifts, shiftCodes, policy }) {
  const now = new Date();
  const thisMonth = { year: now.getFullYear(), month: now.getMonth() };
  const [shown, setShown] = useState(thisMonth);
  const [period, setPeriod] = useState(() => currentPeriod(now));
  const periodLength = periodKeys(shown, '2').length;
  // Months ahead can be opened too (planned schedules; their days show as upcoming), up to a year.
  const lastMonth = addMonths(thisMonth, MONTHS_AHEAD);
  const atLastMonth = shown.year === lastMonth.year && shown.month === lastMonth.month;

  const trendStart = addMonths(shown, -(TREND_MONTHS - 1));
  const from = toDateKey(trendStart.year, trendStart.month, 1);
  const to = dayAfter(lastDayKey(shown)); // a night shift's clock-out lands the next morning
  const attendance = useEmployeeAttendance(employee.id, from, to);
  // Their workload for the month shown, per schedule period (moved here from the Basic info tab).
  const workload = (
    <EmployeeScheduleSummary
      employee={employee}
      shifts={shifts}
      shiftCodes={shiftCodes}
      year={shown.year}
      month={shown.month}
      workingDayThresholdPerPeriod={policy.workingDayThresholdPerPeriod}
    />
  );

  return (
    <div className={classes.page}>
      <div className={classes.header}>
        <div>
          <Text fw={700}>Attendance</Text>
          <Text size="xs" c="dimmed">
            Fingerprint and face clock-ins and clock-outs, read against their schedule and the rules on Configuration.
          </Text>
        </div>
        <Group gap="sm" wrap="wrap" className={classes.pickers}>
        <SegmentedControl
          size="xs"
          radius="md"
          value={period}
          onChange={setPeriod}
          aria-label="Days shown"
          data={[
            { value: '1', label: '1st period · 1–15' },
            { value: '2', label: `2nd period · 16–${15 + periodLength}` },
            { value: 'month', label: 'Whole month' },
          ]}
        />
        <Group gap={4} wrap="nowrap" className={classes.monthPicker}>
          <ActionIcon variant="default" aria-label="Previous month" onClick={() => setShown((m) => addMonths(m, -1))}>
            <ChevronIcon direction="left" />
          </ActionIcon>
          <Text fw={600} size="sm" className={classes.monthLabel}>
            {MONTH_NAMES[shown.month]} {shown.year}
          </Text>
          <ActionIcon variant="default" aria-label="Next month" disabled={atLastMonth} onClick={() => setShown((m) => addMonths(m, 1))}>
            <ChevronIcon direction="right" />
          </ActionIcon>
        </Group>
        </Group>
      </div>

      {attendance.status !== 'ready' ? (
        <>
          {attendance.status === 'error' ? (
            <Alert color="red" variant="light" radius="md" role="alert">
              Unable to load attendance: {getErrorMessage(attendance.error)}
            </Alert>
          ) : (
            <Group justify="center" py="xl">
              <Loader size="sm" />
            </Group>
          )}
          <div className={classes.workload}>{workload}</div>
        </>
      ) : (
        <AttendanceReport
          employee={employee}
          shifts={shifts}
          shiftCodes={shiftCodes}
          policy={policy}
          shown={shown}
          period={period}
          punches={attendance.punches}
          since={attendance.since}
          now={now}
          workload={workload}
        />
      )}
    </div>
  );
}

function AttendanceReport({ employee, shifts, shiftCodes, policy, shown, period, punches, since, now, workload }) {
  const shiftMap = getEmployeeShiftMap(shifts, employee.id);
  // A few hundred punches over six months: cheap enough to work out on every render.
  const daysOf = ({ year, month }, keys = monthDays(year, month)) =>
    buildAttendanceDays({ dateKeys: keys, employee, shiftMap, shiftCodes, punches, trackingSince: since, policy, now });
  // The days shown: the period picked (or the whole month). The trend stays whole months.
  const keys = periodKeys(shown, period);
  const days = daysOf(shown, keys);
  const span = period === 'month' ? 'this month' : 'this period';
  const summary = summarizeAttendance(days);
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const m = addMonths(shown, i - (TREND_MONTHS - 1));
    const totals = summarizeAttendance(daysOf(m));
    return { month: MONTH_NAMES[m.month].slice(0, 3), ...Object.fromEntries(COUNTED.map((s) => [DAY_STATUSES[s].label, totals.byStatus[s]])) };
  });

  const spanStart = keys[0];
  const spanEnd = keys[keys.length - 1];
  const monthPunches = punches
    .filter((p) => p.date >= spanStart && p.date <= spanEnd)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  // How each punch reads now — clock-in, clock-out or a repeat for a shift — from the same day rows
  // as the charts, so the list agrees with them even for punches that arrived late.
  const readings = new Map();
  for (const row of days) {
    row.claimed.forEach((key) => readings.set(key, { role: 'repeat', row }));
    if (row.inKey) readings.set(row.inKey, { role: 'in', row });
    if (row.outKey) readings.set(row.outKey, { role: 'out', row });
  }

  return (
    <>
      {!since ? (
        <Alert color="blue" variant="light" radius="md">
          No punches have been recorded yet. Once a fingerprint or face device is connected (Settings › Biometric devices)
          and they punch in, this fills in.
        </Alert>
      ) : (
        since > spanStart && (
          <Text size="xs" c="dimmed">
            Attendance has been recorded since {new Date(`${since}T00:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}; earlier days aren&apos;t judged.
          </Text>
        )
      )}

      <Text size="sm" fw={600} className={classes.spanTitle}>
        {spanLabel(shown, period)} {shown.year}
      </Text>

      <StatTiles summary={summary} span={span} />

      <div className={classes.grid}>
        <Card title="Clock-in and clock-out" subtitle="Their scheduled time each day, and when they actually clocked in and out" wide>
          <DailyTimesChart days={days} span={span} />
        </Card>
        <Card title="Punctuality" subtitle="How each scheduled day went">
          <PunctualityDonut summary={summary} span={span} />
        </Card>
        <Card title="Late and undertime" subtitle="Minutes past the start, or short of the end, per day" wide>
          <LateUndertimeChart days={days} span={span} />
        </Card>
        <Card title="Arrival" subtitle="Clock-ins compared with the shift's start">
          <ArrivalChart days={days} grace={policy.lateGraceMinutes} span={span} />
        </Card>
        <Card title={`Last ${TREND_MONTHS} months`} subtitle="Scheduled days by how they went" wide>
          <TrendChart trend={trend} />
        </Card>
        <div className={classes.gridItem}>{workload}</div>
        <Card
          title="Punches"
          subtitle={`All ${monthPunches.length} ${span}, newest first`}
          full
        >
          <PunchLog punches={monthPunches} readings={readings} span={span} />
        </Card>
      </div>
    </>
  );
}

function Card({ title, subtitle, wide, full, children }) {
  return (
    <Paper withBorder radius="lg" className={[classes.card, wide && classes.wide, full && classes.full].filter(Boolean).join(' ')}>
      <div>
        <Text fw={700} size="sm">
          {title}
        </Text>
        {subtitle && (
          <Text size="xs" c="dimmed">
            {subtitle}
          </Text>
        )}
      </div>
      {children}
    </Paper>
  );
}

function StatTiles({ summary, span }) {
  const arrival = summary.averageArrival;
  const tiles = [
    {
      label: 'Attendance',
      value: summary.scheduled ? `${summary.present}/${summary.scheduled}` : '—',
      note: summary.scheduled ? `${percent(summary.attendanceRate)} of scheduled days` : 'No scheduled days to judge',
    },
    { label: 'On time', value: percent(summary.onTimeRate), note: 'of clock-ins', tone: summary.onTimeRate !== null && summary.onTimeRate < 0.85 ? 'warn' : undefined },
    { label: 'Late', value: `${summary.lateDays} ${summary.lateDays === 1 ? 'day' : 'days'}`, note: summary.lateMinutes ? `${durationLabel(summary.lateMinutes)} in total` : 'None', tone: summary.lateDays ? 'warn' : undefined },
    { label: 'Undertime', value: `${summary.undertimeDays} ${summary.undertimeDays === 1 ? 'day' : 'days'}`, note: summary.undertimeMinutes ? `${durationLabel(summary.undertimeMinutes)} in total` : 'None', tone: summary.undertimeDays ? 'warn' : undefined },
    {
      label: 'Absent',
      value: `${summary.absent} ${summary.absent === 1 ? 'day' : 'days'}`,
      note: summary.incomplete ? `${summary.incomplete} with a missing punch` : 'No missing punches',
      tone: summary.absent ? 'bad' : undefined,
    },
    {
      label: 'Usual arrival',
      value: arrival === null ? '—' : arrival <= 0 ? `${durationLabel(-arrival)} early` : `${durationLabel(arrival)} late`,
      note: `${summary.workedHours.toFixed(1)} h clocked ${span}`,
    },
  ];
  return (
    <div className={classes.tiles}>
      {tiles.map((tile) => (
        <Paper key={tile.label} withBorder radius="md" className={classes.tile} data-tone={tile.tone}>
          <Text size="xs" c="dimmed" fw={500}>
            {tile.label}
          </Text>
          <Text fw={700} className={classes.tileValue}>
            {tile.value}
          </Text>
          <Text size="xs" c="dimmed">
            {tile.note}
          </Text>
        </Paper>
      ))}
    </div>
  );
}

/* ---------- day by day: scheduled vs. actual ---------- */

const SCHEDULED_FILL = {
  absent: 'var(--viz-critical-soft)',
  untracked: 'var(--viz-muted-soft)',
  upcoming: 'var(--viz-muted-soft)',
};
const PUNCH_MARK_MINUTES = 20; // a lone clock-in or clock-out is drawn this long, so it shows

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const PHONE_ROW_HEIGHT = 20; // per day, when the days run down the page

/**
 * Days across, times down (earlier at the top) — or, on a phone, where 30 days side by side are
 * too cramped, turned on its side: one row per day ("4 Su"), times running left to right.
 *
 * Only the bars are selectable: pointing at one (mouse) or tapping it (touch) picks that day, which
 * is outlined and described under the chart. The day comes from the bar itself — the chart
 * library's own hover tooltip matched bars to the wrong day once the chart was turned on its side.
 */
function DailyTimesChart({ days, span }) {
  const phone = useMediaQuery('(max-width: 48em)');
  const [selected, setSelected] = useState(null); // a date key
  const pick = (item) => setSelected(item?.payload?.date ?? null);
  const rows = days.map((d) => {
    let worked = null;
    if (d.in !== null && d.out !== null) worked = [d.in / 60, d.out / 60];
    else if (d.in !== null) worked = [d.in / 60, (d.in + PUNCH_MARK_MINUTES) / 60];
    else if (d.out !== null) worked = [(d.out - PUNCH_MARK_MINUTES) / 60, d.out / 60];
    // Unscheduled punches: a short mark at each.
    if (!worked && d.status === 'unscheduled') {
      const first = d.punches[0];
      const m = Number(first.time.slice(0, 2)) * 60 + Number(first.time.slice(3, 5));
      worked = [m / 60, (m + PUNCH_MARK_MINUTES) / 60];
    }
    const weekday = WEEKDAYS[new Date(`${d.date}T00:00:00`).getDay()];
    return { ...d, label: phone ? `${d.day} ${weekday}` : String(d.day), scheduled: d.start !== null ? [d.start / 60, d.end / 60] : null, worked };
  });
  const hours = rows.flatMap((r) => [...(r.scheduled ?? []), ...(r.worked ?? [])]);
  if (hours.length === 0) return <Text size="sm" c="dimmed">No working shifts scheduled {span}.</Text>;
  const low = Math.max(0, Math.floor(Math.min(...hours)) - 1);
  const high = Math.ceil(Math.max(...hours)) + 1;
  const step = high - low > 14 || phone ? 4 : 2;
  const ticks = [];
  for (let h = Math.ceil(low / step) * step; h <= high; h += step) ticks.push(h);

  const key = [
    { name: 'Scheduled', color: 'var(--viz-muted)' },
    ...COUNTED.filter((s) => s !== 'absent').map((s) => ({ name: DAY_STATUSES[s].label, color: DAY_STATUSES[s].color })),
    { name: 'Absent (scheduled, no punches)', color: 'var(--viz-critical)' },
  ];
  return (
    <ChartBox label={`Scheduled and actual clock times for each day of ${span}.`}>
      <div className={classes.dailyChart}>
        <ResponsiveContainer width="100%" height={phone ? rows.length * PHONE_ROW_HEIGHT + 30 : 280}>
          {/* Two category axes over the same days (one hidden), so the actual bar sits on top of the
              scheduled one instead of beside it. */}
          <ComposedChart
            data={rows}
            layout={phone ? 'vertical' : 'horizontal'}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barGap={0}
            accessibilityLayer={false}
          >
            <CartesianGrid vertical={phone} horizontal={!phone} stroke="var(--mantine-color-default-border)" />
            {phone ? (
              <>
                <YAxis yAxisId="day" type="category" dataKey="label" tickLine={false} axisLine={false} interval={0} width={50} tick={{ fontSize: 11, fill: 'var(--mantine-color-dimmed)' }} />
                <YAxis yAxisId="worked" type="category" dataKey="label" hide />
                <XAxis
                  type="number"
                  orientation="top"
                  domain={[low, high]}
                  ticks={ticks}
                  tickFormatter={(h) => clockLabel(h * 60)}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--mantine-color-dimmed)' }}
                />
              </>
            ) : (
              <>
                <XAxis xAxisId="day" dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 10, fill: 'var(--mantine-color-dimmed)' }} />
                <XAxis xAxisId="worked" dataKey="label" hide />
                <YAxis
                  reversed
                  domain={[low, high]}
                  ticks={ticks}
                  tickFormatter={(h) => clockLabel(h * 60)}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={{ fontSize: 11, fill: 'var(--mantine-color-dimmed)' }}
                />
              </>
            )}
            <Bar
              {...(phone ? { yAxisId: 'day' } : { xAxisId: 'day' })}
              dataKey="scheduled"
              maxBarSize={phone ? 16 : 20}
              radius={4}
              isAnimationActive={false}
              onMouseEnter={pick}
              onClick={pick}
              style={{ cursor: 'pointer' }}
            >
              {rows.map((r) => (
                <Cell
                  key={r.date}
                  fill={SCHEDULED_FILL[r.status] ?? 'var(--viz-muted-soft-strong)'}
                  {...(r.date === selected ? SELECTED_OUTLINE : {})}
                />
              ))}
            </Bar>
            <Bar
              {...(phone ? { yAxisId: 'worked' } : { xAxisId: 'worked' })}
              dataKey="worked"
              maxBarSize={phone ? 8 : 10}
              radius={3}
              isAnimationActive={false}
              onMouseEnter={pick}
              onClick={pick}
              style={{ cursor: 'pointer' }}
            >
              {rows.map((r) => (
                <Cell key={r.date} fill={DAY_STATUSES[r.status]?.color ?? 'var(--viz-blue)'} />
              ))}
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <DayDetails row={rows.find((r) => r.date === selected)} phone={phone} />
      <ChartKey series={key} />
    </ChartBox>
  );
}

/** The selected day's bar: outlined, so it's clear which day the details are about. */
const SELECTED_OUTLINE = { stroke: 'var(--mantine-color-text)', strokeWidth: 1.5 };

const STATUS_TEXT = {
  ...Object.fromEntries(Object.entries(DAY_STATUSES).map(([k, v]) => [k, v.label])),
  pending: 'In progress',
  upcoming: 'Upcoming',
  untracked: 'Before attendance was recorded',
  unscheduled: 'Punched without a working shift',
  none: 'No working shift',
};

/** The selected day under the chart — or, until one is picked, how to pick one. */
function DayDetails({ row, phone }) {
  if (!row) {
    return (
      <div className={classes.dayDetails} aria-live="polite">
        <Text size="xs" c="dimmed">
          {phone ? 'Tap' : 'Point at'} a day&apos;s bar to see its times.
        </Text>
      </div>
    );
  }
  const date = new Date(`${row.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return (
    <div className={classes.dayDetails} aria-live="polite">
      <Text size="xs" fw={700}>
        {date}
        {row.code && ` · ${row.code}`}
        {row.start !== null && (
          <Text span size="xs" c="dimmed" fw={400}>
            {' '}
            · scheduled {clockLabel(row.start)}–{clockLabel(row.end)}
          </Text>
        )}
      </Text>
      <Text size="xs">
        {(row.in !== null || row.out !== null) && (
          <>
            In {row.in !== null ? clockLabel(row.in) : '—'} · Out {row.out !== null ? clockLabel(row.out) : '—'} ·{' '}
          </>
        )}
        <Text span size="xs" fw={600} style={{ color: DAY_STATUSES[row.status]?.color }}>
          {STATUS_TEXT[row.status]}
          {row.lateMinutes > 0 && ` · ${durationLabel(row.lateMinutes)} late`}
          {row.undertimeMinutes > 0 && ` · ${durationLabel(row.undertimeMinutes)} short`}
        </Text>
      </Text>
    </div>
  );
}

/* ---------- the other charts ---------- */

function PunctualityDonut({ summary, span }) {
  const slices = COUNTED.map((s) => ({ key: s, name: DAY_STATUSES[s].label, value: summary.byStatus[s], color: DAY_STATUSES[s].color }));
  if (summary.scheduled === 0) return <Text size="sm" c="dimmed">No scheduled days to judge {span}.</Text>;
  return (
    <ChartBox label={`Scheduled days: ${slices.map((s) => `${s.value} ${s.name.toLowerCase()}`).join(', ')}.`}>
      <div className={classes.donutRow}>
        <DonutChart
          data={slices.filter((s) => s.value > 0)}
          size={140}
          thickness={22}
          paddingAngle={2}
          chartLabel={summary.scheduled}
          tooltipDataSource="segment"
        />
        <LegendList items={slices.map((s) => ({ label: s.name, value: s.value, color: s.color }))} />
      </div>
    </ChartBox>
  );
}

function LateUndertimeChart({ days, span }) {
  const rows = days.map((d) => ({ day: String(d.day), Late: d.lateMinutes, Undertime: d.undertimeMinutes }));
  const series = [
    { name: 'Late', color: DAY_STATUSES.late.color },
    { name: 'Undertime', color: DAY_STATUSES.undertime.color },
  ];
  if (!rows.some((r) => r.Late || r.Undertime)) return <Text size="sm" c="dimmed">Never late or short {span}.</Text>;
  return (
    <ChartBox label="Minutes late and minutes of undertime per day.">
      <BarChart
        h={200}
        data={rows}
        dataKey="day"
        type="stacked"
        series={series}
        gridAxis="x"
        strokeDasharray="0"
        tickLine="none"
        unit=" min"
        yAxisProps={COUNT_AXIS}
        barProps={SLIM_BARS}
      />
      <ChartKey series={series} />
    </ChartBox>
  );
}

// The Late bucket in the late color, the rest in the neutral one (two stacked series, one empty per bar).
const ARRIVAL_SERIES = [
  { name: 'Days', color: 'var(--viz-teal)' },
  { name: 'Late', color: DAY_STATUSES.late.color },
];

function ArrivalChart({ days, grace, span }) {
  const counts = arrivalHistogram(days, grace);
  if (!counts.some((r) => r.Days)) return <Text size="sm" c="dimmed">No clock-ins {span}.</Text>;
  const rows = counts.map((r) => (r.bucket === 'Late' ? { bucket: r.bucket, Days: 0, Late: r.Days } : { ...r, Late: 0 }));
  return (
    <ChartBox label={`Clock-ins by how early or late: ${counts.map((r) => `${r.Days} ${r.bucket}`).join(', ')}.`}>
      <BarChart
        h={200}
        data={rows}
        dataKey="bucket"
        type="stacked"
        series={ARRIVAL_SERIES}
        gridAxis="x"
        strokeDasharray="0"
        tickLine="none"
        yAxisProps={COUNT_AXIS}
        xAxisProps={{ interval: 0, tick: { fontSize: 10 } }}
        barProps={SLIM_BARS}
      />
      <Text size="xs" c="dimmed">
        Grace = within the {grace}-minute late allowance.
      </Text>
    </ChartBox>
  );
}

function TrendChart({ trend }) {
  const series = COUNTED.map((s) => ({ name: DAY_STATUSES[s].label, color: DAY_STATUSES[s].color }));
  if (!trend.some((m) => series.some((s) => m[s.name]))) return <Text size="sm" c="dimmed">Nothing recorded in these months.</Text>;
  return (
    <ChartBox label={`Scheduled days per month by outcome, for the last ${trend.length} months.`}>
      <BarChart h={220} data={trend} dataKey="month" type="stacked" series={series} gridAxis="x" strokeDasharray="0" tickLine="none" yAxisProps={COUNT_AXIS} barProps={{ ...SLIM_BARS, maxBarSize: 36 }} />
      <ChartKey series={series} />
    </ChartBox>
  );
}

const ROLE_BADGE = {
  in: { label: 'Clock-in', color: 'teal' },
  out: { label: 'Clock-out', color: 'blue' },
  repeat: { label: 'Repeat', color: 'gray' },
};

/** The punches of the days shown (it scrolls), each read against the schedule (`readings`, by punchKey). */
function PunchLog({ punches, readings, span }) {
  if (punches.length === 0) return <Text size="sm" c="dimmed">No punches {span}.</Text>;
  return (
    <ScrollArea.Autosize mah={360} type="auto">
      <Table striped highlightOnHover verticalSpacing={6} fz="sm" className={classes.log}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Date</Table.Th>
            <Table.Th>Time</Table.Th>
            <Table.Th>Punch</Table.Th>
            <Table.Th>By</Table.Th>
            <Table.Th>Shift</Table.Th>
            <Table.Th>Note</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {punches.map((p) => {
            const reading = readings.get(punchKey(p));
            const badge = reading ? ROLE_BADGE[reading.role] : p.type === 'in' ? ROLE_BADGE.in : ROLE_BADGE.out;
            const row = reading?.row;
            return (
              <Table.Tr key={p.id}>
                <Table.Td>{new Date(`${p.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</Table.Td>
                <Table.Td>{clockLabel(Number(p.time.slice(0, 2)) * 60 + Number(p.time.slice(3, 5)))}</Table.Td>
                <Table.Td>
                  <Badge size="sm" variant="light" color={badge.color} tt="none">
                    {badge.label}
                  </Badge>
                </Table.Td>
                <Table.Td c="dimmed">{verifyMethod(p) || '—'}</Table.Td>
                <Table.Td>{row ? `${row.code} ${clockLabel(row.start)}–${clockLabel(row.end)}` : '—'}</Table.Td>
                <Table.Td>
                  {reading?.role === 'in' && row.lateMinutes > 0 ? (
                    <Text span size="sm" c="orange.7" fw={500}>
                      {durationLabel(row.lateMinutes)} late
                    </Text>
                  ) : reading?.role === 'out' && row.undertimeMinutes > 0 ? (
                    <Text span size="sm" c="violet.7" fw={500}>
                      {durationLabel(row.undertimeMinutes)} short
                    </Text>
                  ) : !reading ? (
                    <Text span size="sm" c="dimmed">
                      No shift at this time
                    </Text>
                  ) : (
                    ''
                  )}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </ScrollArea.Autosize>
  );
}
