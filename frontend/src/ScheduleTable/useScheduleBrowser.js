import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MONTHS, buildYearOptions } from './scheduleConfig';
import { buildPeriodScheduleRows, getDaysInMonth } from './scheduleUtils';

/**
 * State for the schedule browser page (`/schedule`): which year/month is being viewed, each
 * period's rows for it, and which half is shown (`half`: 1 or 2). Year, month and half live in the
 * URL (?year=&month=&half=), same idiom as useSchedule.js's toolbar filters, so a particular month
 * can be bookmarked or shared. Year and month default to today's; the half to today's in the
 * current month, else the 1st.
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

  const halfParam = Number(searchParams.get('half'));
  const isThisMonth = year === today.getFullYear() && month === today.getMonth();
  const half = halfParam === 1 || halfParam === 2 ? halfParam : isThisMonth && today.getDate() > 15 ? 2 : 1;
  const setHalf = (value) => setParam('half', value);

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
    year, month, half, yearOptions, monthLabel: `${MONTHS[month]} ${year}`, periods,
    setYear, setMonth, setHalf,
  };
}
