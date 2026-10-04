/**
 * The kinds of holiday (Holidays page; Home's holiday calendar). `color` is a Mantine color name:
 * the badge on the Holidays page and the date marker on Home.
 */
export const HOLIDAY_TYPES = [
  { value: 'regular', label: 'Regular holiday', short: 'Regular', color: 'red' },
  { value: 'specialNonWorking', label: 'Special non-working holiday', short: 'Special non-working', color: 'orange' },
  { value: 'specialWorking', label: 'Special working holiday', short: 'Special working', color: 'blue' },
];

/** A type's details by value (an unknown value reads as the first). */
export const holidayType = (value) => HOLIDAY_TYPES.find((type) => type.value === value) ?? HOLIDAY_TYPES[0];

const isLeapYear = (year) => new Date(year, 1, 29).getMonth() === 1;

/**
 * Where each holiday falls in `year`: one that repeats yearly on its month and day (Feb 29 on the
 * 28th in other years), a one-year one only in its own year. Each comes back as the holiday with
 * `date` set to that day in `year` (`savedDate` keeps the stored one), in date order.
 * `activeOnly` leaves out the ones switched off.
 *
 *   holidaysInYear(holidays, 2027, { activeOnly: true }) // Home's calendar
 */
export function holidaysInYear(holidays, year, { activeOnly = false } = {}) {
  return holidays
    .filter((h) => !activeOnly || h.active !== false)
    .flatMap((h) => {
      if (h.repeatsYearly === false) return h.date.startsWith(`${year}-`) ? [{ ...h, savedDate: h.date }] : [];
      const monthDay = h.date.slice(5) === '02-29' && !isLeapYear(year) ? '02-28' : h.date.slice(5);
      return [{ ...h, savedDate: h.date, date: `${year}-${monthDay}` }];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
