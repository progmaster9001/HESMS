import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MONTHS, buildYearOptions } from './scheduleConfig';
import { buildPeriodScheduleRows, getDaysInMonth } from './scheduleUtils';

/**
 * State for the schedule browser page (`/schedule`): which year/month is being viewed, and
 * each period's rows for it. Year and month live in the URL (?year=&month=), same idiom as
 * useSchedule.js's toolbar filters, so a particular month can be bookmarked or shared. Both
 * default to today's date when the URL doesn't say otherwise.
 */
export default function useScheduleBrowser({
  departments = [],
  employees = [],
  shifts = {},
  shiftCodes = [],
  schedules = {},
} = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const today = new Date();

  const setParam = (key, value) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, String(value));
        return next;
      },
      { replace: true }
    );
  };

  const yearOptions = useMemo(() => buildYearOptions(), []);
  const yearParamRaw = searchParams.get('year');
  const parsedYear = yearParamRaw !== null ? Number(yearParamRaw) : undefined;
  const rawYear = parsedYear !== undefined && Number.isInteger(parsedYear) ? parsedYear : today.getFullYear();
  // A year outside the offered range (an old bookmark, say) falls back to this year.
  const year = yearOptions.some((y) => y.value === rawYear) ? rawYear : today.getFullYear();
  const setYear = (value) => setParam('year', value);

  const monthParamRaw = searchParams.get('month');
  const parsedMonth = monthParamRaw !== null ? Number(monthParamRaw) : undefined;
  const month =
    parsedMonth !== undefined && Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11
      ? parsedMonth
      : today.getMonth();
  const setMonth = (value) => setParam('month', value);

  const daysInMonth = getDaysInMonth(year, month);

  // Two periods, always in this order, each with its own rows — one per schedule created for it.
  const periods = useMemo(
    () => [
      { period: 1, label: '1–15' },
      { period: 2, label: `16–${daysInMonth}` },
    ].map(({ period, label }) => ({
      period,
      label,
      rows: buildPeriodScheduleRows(schedules, departments, employees, shifts, shiftCodes, year, month, period),
    })),
    [schedules, departments, employees, shifts, shiftCodes, year, month, daysInMonth]
  );

  return {
    year, month, yearOptions, monthLabel: `${MONTHS[month]} ${year}`, periods,
    setYear, setMonth,
  };
}
