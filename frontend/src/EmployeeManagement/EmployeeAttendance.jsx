import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart } from '@mantine/charts';
import { useChartAnimation } from '../motion/useChartAnimation';
import { ActionIcon, Alert, Badge, Button, Group, Loader, Radio, ScrollArea, SegmentedControl, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ChartBox, ChartKey } from '../Home/charts/ChartParts';
import { COUNT_AXIS, SLIM_BARS } from '../Home/charts/chartConfig';
import { fixPunch, undoFix } from '../api/attendance';
import Modal from '../components/Modal';
import Panel from '../components/Panel';
import useAsyncAction from '../hooks/useAsyncAction';
import { useEmployeeAttendance } from '../hooks/useAttendance';
import { useDepartments } from '../hooks/useDepartments';
import { useCanFixAttendance } from '../Layout/PermissionsContext';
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
import { STATUS_COLORS } from '../theme/status';
import useStableValue from '../hooks/useStableValue';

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
const PERIODS = ['1', '2', 'month'];
/** { year, month (0–11) } from ?year=&month= (month 1–12), or null when they aren't a real month. */
const monthFromAddress = (params) => {
  const year = Number(params.get('year'));
  const month = Number(params.get('month')) - 1;
  return Number.isInteger(year) && year >= 2000 && year <= 2100 && Number.isInteger(month) && month >= 0 && month <= 11 ? { year, month } : null;
};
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
  // Opens on the month and period in the address when there are some (?year=2026&month=10&period=1,
  // month 1–12: from a schedule's table), otherwise on this month and the period today is in.
  const [searchParams] = useSearchParams();
  const [shown, setShown] = useState(() => monthFromAddress(searchParams) ?? thisMonth);
  const [period, setPeriod] = useState(() => (PERIODS.includes(searchParams.get('period')) ? searchParams.get('period') : currentPeriod(now)));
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
          <Title order={3} size="h5">
            Attendance
          </Title>
          <Text size="xs" c="dimmed">
            Fingerprint and face clock-ins and clock-outs, read against their schedule and the rules on Configuration.
          </Text>
          {attendance.status === 'ready' && <LastRecorded punch={attendance.last} />}
        </div>
        <Group gap="sm" wrap="wrap" className={classes.pickers}>
        <SegmentedControl
          size="xs"
          radius="md"
          value={period}
          onChange={setPeriod}
          aria-label="Days shown"
          data={[
            { value: '1', label: '1st Half · 1–15' },
            { value: '2', label: `2nd Half · 16–${15 + periodLength}` },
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
            <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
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
          onChanged={attendance.reload}
        />
      )}
    </div>
  );
}

/**
 * Their latest punch, whenever it was (not only in the days shown): "Last recorded: Fri, Oct 23, 2026
 * · 5:12 PM · Clock-out · Fingerprint" — or that none has been recorded for them yet.
 */
function LastRecorded({ punch }) {
  if (!punch) {
    return (
      <Text size="sm" mt={6}>
        <Text span fw={600}>
          Last recorded:
        </Text>{' '}
        <Text span c="dimmed">
          no attendance recorded yet
        </Text>
      </Text>
    );
  }
  const date = new Date(`${punch.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const time = clockLabel(Number(punch.time.slice(0, 2)) * 60 + Number(punch.time.slice(3, 5)));
  const how = punch.source === 'manual' ? 'By hand' : verifyMethod(punch);
  return (
    <Text size="sm" mt={6}>
      <Text span fw={600}>
        Last recorded:
      </Text>{' '}
      {date} · {time}
      <Text span c="dimmed">
        {' '}
        · {punch.type === 'out' ? 'Clock-out' : 'Clock-in'}
        {how && ` · ${how}`}
      </Text>
    </Text>
  );
}

function AttendanceReport({ employee, shifts, shiftCodes, policy, shown, period, punches, since, now, workload, onChanged }) {
  // Recording a shift's missing clock-in / clock-out by hand (Admins, or "Can fix attendance"):
  // `fixing` is { row, type } while its dialog is open.
  const canFix = useCanFixAttendance();
  const [fixing, setFixing] = useState(null);
  const undo = useAsyncAction();
  const handleUndo = async (punch) => {
    const failure = await undo.run(() => undoFix(punch.id));
    if (!failure) onChanged?.();
  };
  const shiftMap = getEmployeeShiftMap(shifts, employee.id);
  const departments = useDepartments().data ?? []; // which times of a code are their department's
  // A few hundred punches over six months: cheap enough to work out on every render.
  const daysOf = ({ year, month }, keys = monthDays(year, month)) =>
    buildAttendanceDays({ dateKeys: keys, employee, shiftMap, shiftCodes, punches, trackingSince: since, policy, departments, now });
  // The days shown: the period picked (or the whole month). The trend stays whole months.
  const keys = periodKeys(shown, period);
  const days = daysOf(shown, keys);
  const span = period === 'month' ? 'this month' : 'this half';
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
        <Alert color={STATUS_COLORS.info} variant="light" radius="md">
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

      {/* The period's totals and how its scheduled days went — the figures everything below explains. */}
      <Panel title={`${spanLabel(shown, period)} ${shown.year}`} subtitle="Totals for the days shown">
        <StatStrip summary={summary} span={span} />
        <PunctualityBar summary={summary} span={span} />
      </Panel>

      {/* Two columns on a wide screen: day-by-day detail on the left, the month's workload and the
          arrival pattern beside it; one column (in that order) on a narrower one. */}
      <div className={classes.columns}>
        <div className={classes.column}>
          <Panel title="Clock-in and clock-out" subtitle="Their scheduled time each day, and when they actually clocked in and out">
            <DailyTimesChart days={days} span={span} onFix={canFix ? (row, type) => setFixing({ row, type }) : undefined} />
          </Panel>
          <Panel title="Late and undertime" subtitle="Minutes past the start, or short of the end, per day">
            <LateUndertimeChart days={days} span={span} />
          </Panel>
          <Panel title={`Last ${TREND_MONTHS} months`} subtitle="Scheduled days by how they went">
            <TrendChart trend={trend} />
          </Panel>
        </div>
        <div className={classes.column}>
          {workload}
          <Panel title="Arrival" subtitle="Clock-ins compared with the shift's start">
            <ArrivalChart days={days} grace={policy.lateGraceMinutes} span={span} />
          </Panel>
        </div>
      </div>

      <Panel title="Punches" subtitle={`All ${monthPunches.length} ${span}, newest first`}>
        {undo.error && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            Not undone: {getErrorMessage(undo.error)}
          </Alert>
        )}
        <PunchLog punches={monthPunches} readings={readings} span={span} onUndo={canFix ? handleUndo : undefined} />
      </Panel>

      <FixPunchDialog
        fixing={fixing}
        employee={employee}
        punches={punches}
        readings={readings}
        onClose={() => setFixing(null)}
        onDone={() => {
          setFixing(null);
          onChanged?.();
        }}
      />
    </>
  );
}

/**
 * Records a shift's missing clock-in or clock-out (`fixing`: { row, type }) by hand: one of their
 * punches no shift took (e.g. a clock-out past the allowed window), or a time entered — always with
 * a reason. The day's own date, or the next day (a night shift), for an entered time.
 */
function FixPunchDialog({ fixing, employee, punches, readings, onClose, onDone }) {
  return (
    <Modal
      opened={fixing !== null}
      onClose={onClose}
      title={<Text fw={600}>{fixing?.type === 'out' ? 'Record the clock-out' : 'Record the clock-in'}</Text>}
      centered
      radius="lg"
    >
      {fixing && <FixPunchForm key={`${fixing.row.date}-${fixing.type}`} {...fixing} employee={employee} punches={punches} readings={readings} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

const minutesToTime = (minutes) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

function FixPunchForm({ row, type, employee, punches, readings, onClose, onDone }) {
  const nextDay = dayAfter(row.date);
  // Their punches that day (or the next morning) that no shift took: most likely the one missing.
  const loose = punches
    .filter((p) => (p.date === row.date || p.date === nextDay) && !readings.has(punchKey(p)) && !p.override)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const scheduledAt = type === 'in' ? row.start : row.end;
  const [choice, setChoice] = useState(loose.length ? loose[loose.length - 1].id : 'time');
  const [date, setDate] = useState(scheduledAt >= 1440 ? nextDay : row.date);
  const [time, setTime] = useState(minutesToTime(scheduledAt));
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const save = useAsyncAction();
  const dateLabel = (key) => new Date(`${key}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  const handleSave = async () => {
    if (!reason.trim()) {
      setReasonError('Enter the reason.');
      return;
    }
    const fix = { employeeId: employee.id, shiftDate: row.date, type, reason: reason.trim() };
    const failure = await save.run(() => fixPunch(choice === 'time' ? { ...fix, date, time } : { ...fix, punchId: choice }));
    if (!failure) onDone();
  };

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {dateLabel(row.date)} · {row.code} {clockLabel(row.start)}–{clockLabel(row.end)}. It counts as this shift&apos;s{' '}
        {type === 'in' ? 'clock-in' : 'clock-out'} from now on, with your name and the reason.
      </Text>
      <Radio.Group value={choice} onChange={setChoice} label="The punch">
        <Stack gap={6} mt={6}>
          {loose.map((p) => (
            <Radio
              key={p.id}
              value={p.id}
              label={`Their punch at ${clockLabel(Number(p.time.slice(0, 2)) * 60 + Number(p.time.slice(3, 5)))}${p.date !== row.date ? ` (${dateLabel(p.date)})` : ''}`}
              description="Outside the allowed window, so no shift took it"
            />
          ))}
          <Radio value="time" label="Enter the time" />
        </Stack>
      </Radio.Group>
      {choice === 'time' && (
        <Group gap="sm" grow>
          <SegmentedControl
            data={[
              { value: row.date, label: dateLabel(row.date) },
              { value: nextDay, label: dateLabel(nextDay) },
            ]}
            value={date}
            onChange={setDate}
          />
          <TextInput type="time" aria-label="Time" variant="filled" value={time} onChange={(e) => setTime(e.currentTarget.value)} />
        </Group>
      )}
      <Textarea
        label="Reason"
        placeholder="e.g. The device was down; confirmed by the head nurse"
        variant="filled"
        autosize
        minRows={2}
        maxLength={300}
        required
        value={reason}
        error={reasonError || undefined}
        onChange={(e) => {
          setReason(e.currentTarget.value);
          setReasonError('');
        }}
      />
      {save.error && (
        <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
          {getErrorMessage(save.error)}
        </Alert>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSave} loading={save.pending}>
          Record
        </Button>
      </Group>
    </Stack>
  );
}

/** The period's six totals in one strip, ruled into cells (6, 3 or 2 to a row by the tab's width). */
function StatStrip({ summary, span }) {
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
    <div className={classes.stats}>
      {tiles.map((tile) => (
        <div key={tile.label} className={classes.stat} data-tone={tile.tone}>
          <Text size="xs" c="dimmed" fw={500}>
            {tile.label}
          </Text>
          <Text className={classes.statValue}>{tile.value}</Text>
          <Text size="xs" c="dimmed">
            {tile.note}
          </Text>
        </div>
      ))}
    </div>
  );
}

/**
 * How the scheduled days went, as one bar split by outcome with its counts beside each name — in
 * place of a separate donut card, since the totals strip above already gives the headline numbers.
 */
function PunctualityBar({ summary, span }) {
  if (summary.scheduled === 0) {
    return (
      <Text size="sm" c="dimmed">
        No scheduled days to judge {span}.
      </Text>
    );
  }
  const slices = COUNTED.map((s) => ({ key: s, name: DAY_STATUSES[s].label, value: summary.byStatus[s], color: DAY_STATUSES[s].color }));
  return (
    <ChartBox label={`${summary.scheduled} scheduled days: ${slices.map((s) => `${s.value} ${s.name.toLowerCase()}`).join(', ')}.`}>
      <div className={classes.outcomes}>
        <Text size="xs" c="dimmed" className={classes.outcomesLabel}>
          {summary.scheduled} scheduled {summary.scheduled === 1 ? 'day' : 'days'}
        </Text>
        <div className={classes.outcomeBar}>
          {slices
            .filter((s) => s.value > 0)
            .map((s) => (
              <span key={s.key} style={{ flexGrow: s.value, backgroundColor: s.color }} title={`${s.name}: ${s.value}`} />
            ))}
        </div>
        <div className={classes.outcomeKey}>
          {slices.map((s) => (
            <span key={s.key} className={classes.outcomeItem}>
              <span className={classes.outcomeDot} style={{ backgroundColor: s.color }} />
              {s.name}
              <b>{s.value}</b>
            </span>
          ))}
        </div>
      </div>
    </ChartBox>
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

/**
 * Days across, times down (earlier at the top) — or, on a phone, where 30 days side by side are
 * too cramped, turned on its side: one row per day ("4 Su"), times running left to right.
 *
 * Only the bars are selectable: pointing at one (mouse) or tapping it (touch) picks that day, which
 * is outlined and described under the chart. The day comes from the bar itself — the chart
 * library's own hover tooltip matched bars to the wrong day once the chart was turned on its side.
 */
function DailyTimesChart({ days, span, onFix }) {
  const phone = useMediaQuery('(max-width: 48em)');
  // The day shown under the chart: one clicked (or tapped) stays until another is clicked, so the
  // pointer can move to its buttons over other days; until then, whichever day is pointed at.
  const [hovered, setHovered] = useState(null); // a date key
  const [pinned, setPinned] = useState(null); // a date key
  const selected = pinned ?? hovered;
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
  // Where an hour sits along the time axis, as a percentage (earliest at the top / left).
  const at = (h) => `${((h - low) / (high - low)) * 100}%`;
  const barStyle = (range, color) => ({ '--from': at(range[0]), '--to': at(range[1]), backgroundColor: color });

  // Plain HTML and CSS (no charting library): it lays itself out as the card resizes, with no
  // script running, and picking a day only redraws the day columns.
  return (
    <ChartBox label={`Scheduled and actual clock times for each day of ${span}.`}>
      <div className={classes.dt} data-vertical={phone || undefined}>
        <div className={classes.dtTicks} aria-hidden>
          {ticks.map((h) => (
            <span key={h} className={classes.dtTick} style={{ '--at': at(h) }}>
              {clockLabel(h * 60)}
            </span>
          ))}
        </div>
        <div className={classes.dtPlot}>
          <div className={classes.dtLines} aria-hidden>
            {ticks.map((h) => (
              <span key={h} className={classes.dtLine} style={{ '--at': at(h) }} />
            ))}
          </div>
          <div className={classes.dtDays}>
            {rows.map((r, i) => (
              <button
                key={r.date}
                type="button"
                className={classes.dtDay}
                style={{ '--i': i }}
                data-selected={r.date === selected || undefined}
                aria-label={`${r.label}: ${STATUS_TEXT[r.status] ?? ''}`}
                aria-pressed={r.date === pinned}
                onMouseEnter={() => setHovered(r.date)}
                onFocus={() => setHovered(r.date)}
                onClick={() => setPinned(r.date)}
              >
                <span className={classes.dtTrack}>
                  {r.scheduled && (
                    <span className={`${classes.dtBar} ${classes.dtScheduled}`} style={barStyle(r.scheduled, SCHEDULED_FILL[r.status] ?? 'var(--viz-muted-soft-strong)')} />
                  )}
                  {r.worked && (
                    <span className={`${classes.dtBar} ${classes.dtWorked}`} style={barStyle(r.worked, DAY_STATUSES[r.status]?.color ?? 'var(--viz-blue)')} />
                  )}
                </span>
                <span className={classes.dtLabel}>{r.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <DayDetails row={rows.find((r) => r.date === selected)} phone={phone} onFix={onFix} pinned={pinned !== null} />
      <ChartKey series={key} />
    </ChartBox>
  );
}

const STATUS_TEXT = {
  ...Object.fromEntries(Object.entries(DAY_STATUSES).map(([k, v]) => [k, v.label])),
  pending: 'In progress',
  upcoming: 'Upcoming',
  untracked: 'Before attendance was recorded',
  unscheduled: 'Punched without a working shift',
  none: 'No working shift',
};

/**
 * The selected day under the chart — or, until one is picked, how to pick one. With `onFix` (may
 * fix attendance), a shift that's over with a punch missing offers to record it.
 */
function DayDetails({ row, phone, onFix, pinned = false }) {
  if (!row) {
    return (
      <div className={classes.dayDetails} aria-live="polite">
        <Text size="xs" c="dimmed">
          {phone ? 'Tap a day’s bar to see its times.' : 'Point at a day’s bar to see its times; click it to keep it here.'}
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
      {[row.fixedIn, row.fixedOut].filter(Boolean).map((p) => (
        <Text key={p.id} size="xs" c="dimmed">
          {p.override.type === 'in' ? 'Clock-in' : 'Clock-out'} recorded by hand{p.override.byName ? ` by ${p.override.byName}` : ''}: {p.override.reason}
        </Text>
      ))}
      {onFix && ['incomplete', 'absent'].includes(row.status) && !pinned && !phone && (
        <Text size="xs" c="dimmed" mt={4}>
          Click the day to record its missing punch.
        </Text>
      )}
      {onFix && ['incomplete', 'absent'].includes(row.status) && (pinned || phone) && (
        <Group gap="xs" mt={6}>
          {row.in === null && (
            <Button size="compact-xs" variant="light" onClick={() => onFix(row, 'in')}>
              Record clock-in
            </Button>
          )}
          {row.out === null && (
            <Button size="compact-xs" variant="light" onClick={() => onFix(row, 'out')}>
              Record clock-out
            </Button>
          )}
        </Group>
      )}
    </div>
  );
}

/* ---------- the other charts ---------- */

function LateUndertimeChart({ days, span }) {
  const chartAnimation = useChartAnimation();
  // The same array while the numbers stay the same, so hovering a day doesn't grow the bars again.
  const rows = useStableValue(days.map((d) => ({ day: String(d.day), Late: d.lateMinutes, Undertime: d.undertimeMinutes })));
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
        barProps={{ ...SLIM_BARS, ...chartAnimation }}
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
  const chartAnimation = useChartAnimation();
  const counts = arrivalHistogram(days, grace);
  const rows = useStableValue(counts.map((r) => (r.bucket === 'Late' ? { bucket: r.bucket, Days: 0, Late: r.Days } : { ...r, Late: 0 })));
  if (!counts.some((r) => r.Days)) return <Text size="sm" c="dimmed">No clock-ins {span}.</Text>;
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
        // Short labels ("30+", "15–30"…) so they fit a narrow column; the note below says they're minutes early.
        xAxisProps={{ interval: 0, tick: { fontSize: 10 }, tickFormatter: (bucket) => bucket.replace(' early', '') }}
        barProps={{ ...SLIM_BARS, ...chartAnimation }}
      />
      <Text size="xs" c="dimmed">
        Minutes before the start. Grace = within the {grace}-minute late allowance.
      </Text>
    </ChartBox>
  );
}

function TrendChart({ trend: given }) {
  const chartAnimation = useChartAnimation();
  const trend = useStableValue(given);
  const series = COUNTED.map((s) => ({ name: DAY_STATUSES[s].label, color: DAY_STATUSES[s].color }));
  if (!trend.some((m) => series.some((s) => m[s.name]))) return <Text size="sm" c="dimmed">Nothing recorded in these months.</Text>;
  return (
    <ChartBox label={`Scheduled days per month by outcome, for the last ${trend.length} months.`}>
      <BarChart h={220} data={trend} dataKey="month" type="stacked" series={series} gridAxis="x" strokeDasharray="0" tickLine="none" yAxisProps={COUNT_AXIS} barProps={{ ...SLIM_BARS, maxBarSize: 36, ...chartAnimation }} />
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
function PunchLog({ punches, readings, span, onUndo }) {
  if (punches.length === 0) return <Text size="sm" c="dimmed">No punches {span}.</Text>;
  return (
    <ScrollArea.Autosize mah={420} type="auto" offsetScrollbars>
      <Table striped highlightOnHover stickyHeader verticalSpacing={6} fz="sm" className={classes.log}>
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
                <Table.Td c="dimmed">{p.source === 'manual' ? 'By hand' : verifyMethod(p) || '—'}</Table.Td>
                <Table.Td>{row ? `${row.code} ${clockLabel(row.start)}–${clockLabel(row.end)}` : '—'}</Table.Td>
                <Table.Td>
                  {p.override && (
                    <Group gap={6} wrap="nowrap" align="flex-start">
                      <Text span size="xs" c="dimmed">
                        Recorded{p.override.byName ? ` by ${p.override.byName}` : ''}: {p.override.reason}
                      </Text>
                      {onUndo && (
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => onUndo(p)}>
                          Undo
                        </Button>
                      )}
                    </Group>
                  )}
                  {p.override ? null : reading?.role === 'in' && row.lateMinutes > 0 ? (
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
