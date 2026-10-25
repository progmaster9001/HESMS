import { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Button, Popover, Text, Title, UnstyledButton } from '@mantine/core';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import { getClockTimes } from '../api/attendance';
import { getWeather } from '../api/weather';
import { onLiveChange } from '../hooks/useLiveUpdates';
import { isStatusSchedulable } from '../EmployeeManagement/employeeUtils';
import { useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { useSchedules, useShifts } from '../hooks/useSchedules';
import { useHolidays } from '../hooks/useHolidays';
import { usePolicySettings } from '../hooks/useSettings';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { useStatuses } from '../hooks/useStatuses';
import { useDepartmentScope, usePermissions } from '../Layout/PermissionsContext';
import { pickedDepartmentIds, positionAsOf, suffixOf, withSuffix } from '../ScheduleTable/scheduleUtils';
import { getLeaveCreditOverages } from '../EmployeeManagement/employeeScheduleUtils';
import AttentionCard from './AttentionCard';
import DatesCard from './DatesCard';
import TodayCard from './TodayCard';
import WeatherCard from './WeatherCard';
import WeatherIcon from './weather/WeatherIcon';
import { describeWeather } from './weather/weatherCodes';
import { ChartSkeleton } from './charts/ChartParts';
import {
  ageBands,
  birthdaysThisMonth,
  currentPeriodDays,
  dateKeyOf,
  dayCounts,
  emptySchedules,
  employmentSplit,
  getDayRows,
  onDutyNow,
  leaveBreakdown,
  licenseAlerts,
  licenseBreakdown,
  overtimeAlerts,
  sexSplit,
  splitDay,
  statusBreakdown,
  tenureBands,
  topPositions,
  unassignedToday,
} from './homeUtils';
import classes from './Home.module.css';

// The chart cards pull in the charting library, so they load separately from the rest of the app —
// Home itself appears right away and each chart fills in when its code arrives.
const PeriodTrendCard = lazy(() => import('./charts/PeriodTrendCard'));
const TeamCard = lazy(() => import('./charts/TeamCard'));

const greetingFor = (hour) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');

/**
 * The landing page: today at a glance. Every card and chart works from the employees, departments
 * and schedules the signed-in user is allowed to see — a user limited to certain departments (Users
 * page) gets counts, lists and charts for those departments only, never anyone else's. The header's
 * shortcuts (Open schedules, View employees) only appear for pages the user's role can open.
 *
 * "On duty" means a saved shift today whose code counts as working (the same notion the employee
 * form's Shift summary uses), so the shift-based cards and charts fill in as schedules are saved.
 *
 * Its inputs load through the data layer (src/hooks/); the numbers are computed here, in the
 * browser, from the whole roster and all shifts (pure functions in homeUtils.js). That's the
 * piece most worth moving server-side later (see docs/ARCHITECTURE.md, technical debt).
 *
 *   <Home currentUser={user} />
 */
export default function Home({ currentUser }) {
  const employees = useEmployeeDirectory();
  const departments = useDepartments();
  const positions = usePositions();
  const statuses = useStatuses();
  const shiftCodes = useShiftCodes();
  const shifts = useShifts();
  const schedules = useSchedules();
  const policy = usePolicySettings();
  const holidays = useHolidays();

  return (
    <DataState
      state={combineResources(employees, departments, positions, statuses, shiftCodes, shifts, schedules, policy, holidays)}
      loadingLabel="Loading today's overview…"
      errorTitle="Unable to load the dashboard."
      card
    >
      {() => (
        <HomeView
          currentUser={currentUser}
          employees={employees.data}
          departments={departments.data}
          positions={positions.data}
          statuses={statuses.data}
          shiftCodes={shiftCodes.data}
          shifts={shifts.data}
          schedules={schedules.data}
          workingDayThresholdPerPeriod={policy.data.workingDayThresholdPerPeriod}
          licenseExpiryWarningDays={policy.data.licenseExpiryWarningDays}
          holidays={holidays.data}
        />
      )}
    </DataState>
  );
}

function HomeView({
  currentUser,
  employees,
  departments,
  positions,
  statuses,
  shiftCodes,
  shifts,
  schedules,
  workingDayThresholdPerPeriod,
  licenseExpiryWarningDays,
  holidays,
}) {
  const scope = useDepartmentScope();
  const scheduleCan = usePermissions('schedule');
  const employeesCan = usePermissions('employees');
  const settingsCan = usePermissions('settings');
  // Which cards this role sees (Users › Access matrix › Home).
  const show = {
    weather: usePermissions('homeWeather').view,
    today: usePermissions('homeToday').view,
    holidays: usePermissions('homeHolidays').view,
    birthdays: usePermissions('homeBirthdays').view,
    period: usePermissions('homePeriod').view,
    team: usePermissions('homeTeam').view,
    attention: usePermissions('homeAttention').view,
    leaveCredits: usePermissions('homeLeaveCredits').view,
  };
  // Whether each person on Duties today has clocked in: its own privilege (Users › Access matrix › Home).
  const canSeeClockTimes = usePermissions('homeClockTimes').view;
  // Re-rendered every minute, so "on duty now" follows the clock.
  const [, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  const today = new Date();
  const todayKey = dateKeyOf(today);
  const yesterdayKey = dateKeyOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
  const clockTimes = useClockTimes(canSeeClockTimes && show.today, yesterdayKey, todayKey);
  // A duty row's clock-in / clock-out (for its own shift day), or null when they aren't shown.
  const clockOf = clockTimes ? (row) => clockTimes.get(`${row.employee.id}|${row.dateKey}`) ?? {} : null;
  // The weather card's, and the Duties today sky's cloud and rain (and its sunrise and sunset).
  const weather = useWeather(show.weather);

  // Everything below is computed from these — the user's own slice of the data, nothing else.
  const scopedEmployees = employees.filter((e) => scope.allows(e.departmentId));
  const scopedDepartments = departments.filter((d) => scope.allows(d.id));
  const scopedSchedules = Object.values(schedules).filter((s) => pickedDepartmentIds(s).every(scope.allows));
  // Resigned/trainee-style statuses (not included in scheduling) don't count toward staffing or alerts.
  const activeEmployees = scopedEmployees.filter((e) => isStatusSchedulable(statuses, e.status));

  const { working, off, byPeriod } = splitDay(getDayRows({ employees: scopedEmployees, shifts, shiftCodes, dateKey: todayKey }));
  // Within their shift's time right now (yesterday's night shifts included).
  const workingNow = onDutyNow({
    todayRows: working,
    yesterdayRows: splitDay(getDayRows({ employees: scopedEmployees, shifts, shiftCodes, dateKey: yesterdayKey })).working,
    now: today,
    departments,
  });

  const labelOf = (employee) => {
    const position = positionAsOf(employee, todayKey);
    return { name: withSuffix(employee.name, suffixOf(positions, position)), position };
  };
  const departmentName = (id) => departments.find((d) => d.id === id)?.name ?? '';

  // "Showing: Nursing" — the departments a limited user was set up with (a main one covers its subs).
  const limitedTo = scopedDepartments
    .filter((d) => !d.parentId || !scope.allows(d.parentId))
    .map((d) => d.name);

  const dateLabel = today.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const firstName = (currentUser?.name ?? '').split(' ')[0];

  // ---- lists
  const unassigned = unassignedToday({ schedules: scopedSchedules, employees: activeEmployees, shifts, today });
  const licenses = licenseAlerts(activeEmployees, licenseExpiryWarningDays);
  const overtime = overtimeAlerts({
    employees: activeEmployees,
    shifts,
    shiftCodes,
    threshold: workingDayThresholdPerPeriod,
    today,
  });
  const emptyOnes = emptySchedules({ schedules: scopedSchedules, shifts, today });
  const birthdays = birthdaysThisMonth(activeEmployees, today);
  // Over their leave credits (a schedule may be saved that way): most over first, then by name.
  const leaveOverages = getLeaveCreditOverages(activeEmployees, shifts, shiftCodes).sort(
    (a, b) => b.over - a.over || a.employee.name.localeCompare(b.employee.name)
  );

  // ---- charts
  const periodDays = currentPeriodDays(today);
  const periodCounts = dayCounts({ employees: scopedEmployees, shifts, shiftCodes, dateKeys: periodDays.map((d) => d.key) });
  const statusData = statusBreakdown(scopedEmployees, statuses);
  const profileData = {
    tenure: tenureBands(activeEmployees, today),
    age: ageBands(activeEmployees),
    sex: sexSplit(activeEmployees),
    employment: employmentSplit(activeEmployees),
  };
  const positionData = topPositions(activeEmployees, 8);
  const licenseData = licenseBreakdown(activeEmployees, licenseExpiryWarningDays);
  const leaveData = leaveBreakdown({ employees: activeEmployees, shifts, shiftCodes, today });

  // A chart card, loaded on demand: a placeholder of about the card's height shows meanwhile.
  const chart = (node, height) => <Suspense fallback={<ChartSkeleton height={height} />}>{node}</Suspense>;
  const hasPeriod = periodCounts.some((c) => c.assigned > 0);

  // The weather is a reading in the header (its forecast a click away) when there is some; otherwise a
  // short line there says why — no card for it either way.
  const weatherReady = Boolean(weather?.configured && !weather.unavailable && weather.current);
  const weatherLine = !show.weather || !weather ? null : weatherReady ? (
    <WeatherReading weather={weather} now={today} canSetUp={settingsCan.edit} />
  ) : !weather.configured ? (
    settingsCan.edit && (
      <Anchor component={Link} to="/settings" size="sm">
        Set a weather location
      </Anchor>
    )
  ) : (
    <Text span size="sm" c="dimmed">
      Weather unavailable
    </Text>
  );

  // What Home shows, by how much it matters:
  //   primary   — who is on duty today (main column) and what needs acting on (side column);
  //   secondary — this half's staffing (main) and the dates to plan around (side);
  //   tertiary  — how the team breaks down, last in the side column.
  // `order` is where each falls when the two columns become one on a narrower screen.
  const showAttention = show.attention || show.leaveCredits;
  const allCards = [
    {
      key: 'today',
      shown: show.today,
      column: 'main',
      order: 1,
      node: (
        <TodayCard
          rows={working}
          nowRows={workingNow}
          now={today}
          byPeriod={byPeriod}
          offRows={off}
          unassigned={unassigned}
          dateLabel={dateLabel}
          departments={scopedDepartments}
          labelOf={labelOf}
          clockOf={clockOf}
          weather={weather?.current ? weather : null}
        />
      ),
    },
    {
      key: 'attention',
      shown: showAttention,
      column: 'side',
      order: 2,
      // Each kind only for a role that may see it (Users › Access matrix › Home).
      node: (
        <AttentionCard
          licenses={show.attention ? licenses : []}
          overtime={show.attention ? overtime : []}
          emptySchedules={show.attention ? emptyOnes : []}
          leaveOverages={show.leaveCredits ? leaveOverages : []}
          labelOf={labelOf}
          departmentName={departmentName}
          canViewEmployees={employeesCan.view}
          canOpenSchedules={scheduleCan.edit}
          threshold={workingDayThresholdPerPeriod}
          licenseWarningDays={licenseExpiryWarningDays}
        />
      ),
    },
    {
      key: 'trend',
      shown: show.period,
      column: 'main',
      order: 3,
      node: chart(<PeriodTrendCard days={periodDays} counts={periodCounts} todayKey={todayKey} />, hasPeriod ? 390 : 120),
    },
    {
      key: 'dates',
      shown: show.holidays || show.birthdays,
      column: 'side',
      order: 4,
      node: (
        <DatesCard
          holidays={holidays}
          birthdays={birthdays}
          today={today}
          labelOf={labelOf}
          canViewEmployees={employeesCan.view}
          showHolidays={show.holidays}
          showBirthdays={show.birthdays}
        />
      ),
    },
    {
      key: 'team',
      shown: show.team,
      column: 'side',
      order: 5,
      node: chart(
        <TeamCard statuses={statusData} profile={profileData} positions={positionData} licenses={licenseData} leave={leaveData} />,
        400
      ),
    },
  ];
  const cards = allCards.filter((card) => card.shown);
  const columns = ['main', 'side'].map((column) => cards.filter((card) => card.column === column)).filter((column) => column.length > 0);

  return (
    <div className={classes.page}>
      <header className={classes.header}>
        <div className={classes.headerText}>
          <Title order={2}>
            {greetingFor(today.getHours())}
            {firstName ? `, ${firstName}` : ''}
          </Title>
          <div className={classes.headerMeta}>
            <Text span size="sm" c="dimmed">
              {dateLabel}
              {scope.limited && ` · Showing ${limitedTo.join(', ') || 'no departments'} only`}
            </Text>
            {weatherLine}
          </div>
        </div>

        {/* The everyday jumps: the schedules first (the app's main work), then the employee list. */}
        <div className={classes.actions}>
          {scheduleCan.view && (
            <Button component={Link} to="/schedule">
              Open schedules
            </Button>
          )}
          {employeesCan.view && (
            <Button component={Link} to="/employees" variant="default">
              View employees
            </Button>
          )}
        </div>
      </header>

      {cards.length === 0 && (
        <Text size="sm" c="dimmed">
          Nothing is set to show on Home for your role. An administrator can choose what you see in Users › Access matrix.
        </Text>
      )}

      {/* Two columns of different widths on a wide screen, one (by `order`) on a narrower one. */}
      <div className={classes.layout}>
        {cards.length > 0 && (
          <div className={classes.grid} data-columns={columns.length}>
            {columns.map((column, c) => (
              <div key={column[0].column} className={classes.column}>
                {column.map((card, i) => (
                  // --slot / --col: where it is, so the cards come in one after another (Home.module.css).
                  <div key={card.key} className={classes.slot} style={{ order: card.order, '--slot': i, '--col': c }}>
                    {card.node}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The header's weather: now (icon, temperature, condition), opening the full forecast — today's
 * high and low, rain, sun times and the hours ahead (WeatherCard, without its card) — on a click.
 */
function WeatherReading({ weather, now, canSetUp }) {
  const { current } = weather;
  const { label } = describeWeather(current.code);
  const temperature = Math.round(current.temperature);
  return (
    <Popover width={380} position="bottom-start" shadow="md" radius="md">
      <Popover.Target>
        <UnstyledButton className={classes.weatherReading} aria-label={`Weather: ${temperature}°, ${label}. Show the forecast`}>
          <WeatherIcon code={current.code} isDay={current.isDay} size={18} />
          <span className={classes.weatherTemp}>{temperature}°</span>
          <span>{label}</span>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <WeatherCard weather={weather} now={now} canSetUp={canSetUp} bare />
      </Popover.Dropdown>
    </Popover>
  );
}

/**
 * Clock-in / clock-out times for yesterday's and today's shifts (a night shift from yesterday is
 * still on duty this morning), as a Map of 'employeeId|YYYY-MM-DD' → { clockIn, clockOut } - or
 * null when not wanted (`enabled` false) or not loaded yet. Read again whenever punches arrive
 * (live updates: 'attendance').
 */
function useClockTimes(enabled, from, to) {
  const [times, setTimes] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    const load = () =>
      getClockTimes({ from, to })
        .then((list) => current && setTimes(new Map(list.map((t) => [`${t.employeeId}|${t.date}`, t]))))
        .catch(() => {}); // left as it was: the card works without them
    load();
    const stop = onLiveChange((resources) => {
      if (!resources || resources.includes('attendance')) load();
    });
    return () => {
      current = false;
      stop();
    };
  }, [enabled, from, to]);
  return enabled ? times : null;
}

/**
 * Today's weather (api/weather.js) - null while loading or when not wanted (`enabled` false). Read
 * again every 15 minutes (the server asks Open-Meteo at most every 30) and when the location is
 * changed in Settings (live updates: 'weather').
 */
function useWeather(enabled) {
  const [weather, setWeather] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    const load = () =>
      getWeather()
        .then((answer) => current && setWeather(answer))
        .catch(() => current && setWeather((last) => last ?? { configured: true, unavailable: true, reason: 'the server did not answer' }));
    load();
    const timer = setInterval(load, 15 * 60_000);
    const stop = onLiveChange((resources) => {
      if (!resources || resources.includes('weather')) load();
    });
    return () => {
      current = false;
      clearInterval(timer);
      stop();
    };
  }, [enabled]);
  return enabled ? weather : null;
}
