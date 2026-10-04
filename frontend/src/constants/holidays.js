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
