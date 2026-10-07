import { useState } from 'react';
import { ActionIcon, Group, Text, Tooltip } from '@mantine/core';
import { HOLIDAY_TYPES, holidayType, holidaysInYear } from '../constants/holidays';
import { MONTHS } from '../ScheduleTable/scheduleConfig';
import HomeCard from './HomeCard';
import classes from './Home.module.css';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
// When a day has more than one holiday, its marker takes the most significant kind.
const RANK = { regular: 0, specialNonWorking: 1, specialWorking: 2 };

/**
 * Home's holiday card: a month calendar with each holiday's date marked in its kind's color;
 * hovering (or tapping) a marked day shows what it is. Starts on the current month; the arrows step
 * through months. `holidays` is every holiday ([{ id, name, date, type, repeatsYearly, active }]):
 * yearly ones show on their day in every year, and switched-off ones don't show at all.
 */
export default function HolidaysCard({ holidays, today }) {
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const { year, month } = cursor;
  const step = (delta) =>
    setCursor(({ year: y, month: m }) => {
      const next = new Date(y, m + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });

  const prefix = `${year}-${pad(month + 1)}-`;
  const inMonth = holidaysInYear(holidays, year, { activeOnly: true }).filter((h) => h.date.startsWith(prefix));
  const byDay = {};
  inMonth.forEach((h) => {
    (byDay[Number(h.date.slice(8, 10))] ??= []).push(h);
  });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlanks = new Date(year, month, 1).getDay();
  const todayKey = keyOf(today.getFullYear(), today.getMonth(), today.getDate());
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

  return (
    <HomeCard title="Holidays" subtitle={`${MONTHS[month]} ${year}`} badge={inMonth.length}>
      <div className={classes.holidayCalendar}>
        <Group justify="space-between" wrap="nowrap" mb={6}>
          <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Previous month" onClick={() => step(-1)}>
            ‹
          </ActionIcon>
          {/* "Nov 2026" on a phone, where the calendar is narrow. */}
          <Text size="xs" fw={600} className={classes.calendarMonth}>
            <span className={classes.monthFull}>{MONTHS[month]}</span>
            <span className={classes.monthShort}>{MONTHS[month].slice(0, 3)}</span> {year}
          </Text>
          <Group gap={2} wrap="nowrap">
            {!isCurrentMonth && (
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label="Back to this month"
                title="Back to this month"
                onClick={() => setCursor({ year: today.getFullYear(), month: today.getMonth() })}
              >
                •
              </ActionIcon>
            )}
            <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Next month" onClick={() => step(1)}>
              ›
            </ActionIcon>
          </Group>
        </Group>

        <div className={classes.calendarGrid} role="grid" aria-label={`${MONTHS[month]} ${year}`}>
          {WEEKDAYS.map((label, i) => (
            <span key={`h${i}`} className={classes.calendarHead} data-weekend={i === 0 || i === 6 || undefined}>
              {label}
            </span>
          ))}
          {Array.from({ length: leadingBlanks }, (_, i) => (
            <span key={`b${i}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const dayHolidays = byDay[day] ?? [];
            const main = [...dayHolidays].sort((a, b) => RANK[a.type] - RANK[b.type])[0];
            const color = main ? holidayType(main.type).color : null;
            const cell = (
              <span
                key={day}
                className={classes.calendarDay}
                data-today={keyOf(year, month, day) === todayKey || undefined}
                data-holiday={main ? true : undefined}
                style={
                  color
                    ? { backgroundColor: `var(--mantine-color-${color}-light)`, color: `var(--mantine-color-${color}-light-color)` }
                    : undefined
                }
              >
                {day}
              </span>
            );
            return main ? (
              <Tooltip
                key={day}
                label={<HolidayTip date={new Date(year, month, day)} holidays={dayHolidays} />}
                withArrow
                arrowSize={8}
                position="top"
                events={{ hover: true, focus: true, touch: true }}
                classNames={{ tooltip: classes.holidayTip, arrow: classes.holidayTipArrow }}
              >
                {cell}
              </Tooltip>
            ) : (
              cell
            );
          })}
        </div>

        <div className={classes.calendarLegend}>
          {HOLIDAY_TYPES.map((type) => (
            <span key={type.value} className={classes.legendEntry}>
              <span className={classes.legendDot} style={{ backgroundColor: `var(--mantine-color-${type.color}-6)` }} />
              {type.short}
            </span>
          ))}
        </div>
      </div>
    </HomeCard>
  );
}

/** A marked day's tooltip: the date, then each holiday on it with its kind (in the kind's color). */
function HolidayTip({ date, holidays }) {
  return (
    <div>
      <div className={classes.holidayTipDate}>{date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
      {holidays.map((holiday) => {
        const type = holidayType(holiday.type);
        return (
          <div key={holiday.id} className={classes.holidayTipRow}>
            <span className={classes.legendDot} style={{ backgroundColor: `var(--mantine-color-${type.color}-6)` }} />
            <div>
              <div className={classes.holidayTipName}>{holiday.name}</div>
              <div className={classes.holidayTipType} style={{ color: `var(--mantine-color-${type.color}-light-color)` }}>
                {type.label}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
