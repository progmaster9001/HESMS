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
 * A holiday's tint on its day heading of a printed schedule, and its swatch in the Holidays box
 * (paper: fixed colors), by type — the type's `color`.
 */
export const HOLIDAY_PRINT_TINT = {
  regular: 'rgba(224, 49, 49, 0.2)',
  specialNonWorking: 'rgba(247, 103, 7, 0.2)',
  specialWorking: 'rgba(28, 126, 214, 0.18)',
};

/** The outline around a holiday's day column on a printed schedule, by type (the type's `color`). */
export const HOLIDAY_PRINT_LINE = {
  regular: '#e03131',
  specialNonWorking: '#f76707',
  specialWorking: '#1c7ed6',
};

/**
 * The active holidays falling on these days (`days`: [{ key: 'YYYY-MM-DD' }]), as a Map of date →
 * { date, name, type, color }: a day with more than one shows the first by type (regular first) and
 * all their names.
 */
export function holidaysByDate(holidays, days) {
  const keys = new Set(days.map((d) => d.key));
  const years = [...new Set(days.map((d) => Number(d.key.slice(0, 4))))];
  const rank = (type) => HOLIDAY_TYPES.findIndex((t) => t.value === type);
  const byDate = new Map();
  years
    .flatMap((year) => holidaysInYear(holidays, year, { activeOnly: true }))
    .filter((h) => keys.has(h.date))
    .sort((a, b) => rank(a.type) - rank(b.type))
    .forEach((h) => {
      const seen = byDate.get(h.date);
      if (seen) seen.name = `${seen.name} / ${h.name}`;
      else byDate.set(h.date, { date: h.date, name: h.name, type: h.type, color: holidayType(h.type).color });
    });
  return byDate;
}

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
