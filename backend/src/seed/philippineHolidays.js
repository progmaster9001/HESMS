/**
 * The usual Philippine national holidays for a year, for the sample data and the simulated
 * hospital (development only). The real list is proclaimed each year and has movable dates (and
 * Eid holidays) that aren't computed here; on a real installation holidays are entered on the
 * Holidays page.
 *
 *   philippineHolidays(2026) → [{ date: '2026-01-01', name: "New Year's Day", type: 'regular', repeatsYearly: true }, …]
 *
 * Fixed-date ones repeat yearly; the ones whose date moves (Holy Week, National Heroes Day) don't.
 * `philippineHolidaysFor([2026, 2027])` is the list to store for several years: each fixed one once
 * (it repeats), each movable one for every year.
 */

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** Easter Sunday (anonymous Gregorian computus). */
function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

export function philippineHolidays(year) {
  const sunday = easter(year);
  const heroesDay = new Date(year, 8, 0); // last day of August…
  while (heroesDay.getDay() !== 1) heroesDay.setDate(heroesDay.getDate() - 1); // …back to its last Monday

  const on = (month, day) => new Date(year, month, day);
  const list = [
    [on(0, 1), "New Year's Day", 'regular'],
    [on(1, 25), 'EDSA People Power Revolution Anniversary', 'specialWorking'],
    [addDays(sunday, -3), 'Maundy Thursday', 'regular'],
    [addDays(sunday, -2), 'Good Friday', 'regular'],
    [addDays(sunday, -1), 'Black Saturday', 'specialNonWorking'],
    [on(3, 9), 'Araw ng Kagitingan', 'regular'],
    [on(4, 1), 'Labor Day', 'regular'],
    [on(5, 12), 'Independence Day', 'regular'],
    [on(7, 21), 'Ninoy Aquino Day', 'specialNonWorking'],
    [heroesDay, 'National Heroes Day', 'regular'],
    [on(10, 1), "All Saints' Day", 'specialNonWorking'],
    [on(10, 2), "All Souls' Day", 'specialNonWorking'],
    [on(10, 30), 'Bonifacio Day', 'regular'],
    [on(11, 8), 'Feast of the Immaculate Conception', 'specialNonWorking'],
    [on(11, 24), 'Christmas Eve', 'specialNonWorking'],
    [on(11, 25), 'Christmas Day', 'regular'],
    [on(11, 30), 'Rizal Day', 'regular'],
    [on(11, 31), 'Last Day of the Year', 'specialNonWorking'],
  ];
  return list
    .map(([date, name, type]) => ({ date: key(date), name, type, repeatsYearly: !MOVABLE.has(name) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const MOVABLE = new Set(['Maundy Thursday', 'Good Friday', 'Black Saturday', 'National Heroes Day']);

export function philippineHolidaysFor(years) {
  return years.flatMap((year, i) => philippineHolidays(year).filter((h) => !h.repeatsYearly || i === 0));
}
