import { memo } from 'react';
import { Table } from '@mantine/core';
import { cx } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

/**
 * One day cell. The chosen code is shown as a chip in that code's own colors,
 * with a transparent native <select> on top: click (or tap) to pick a code,
 * and phones get their own native picker for free.
 *
 * Wrapped in memo: `options` and `onChange` are stable, so choosing a shift only
 * re-renders that one cell. `holidayColor`: the day is a holiday of that kind (a Mantine color
 * name — constants/holidays.js), tinting the whole column.
 */
function ShiftCell({ employeeId, dateKey, value, shift, isWeekend, isToday, holidayColor, options, onChange, locked }) {
  // keep showing a code that isn't in this employee's list (e.g. assigned before it was taken away)
  const isKnown = !value || options.some((option) => option.code === value);

  return (
    <Table.Td
      className={classes.dayCell}
      data-weekend={isWeekend || undefined}
      data-today={isToday || undefined}
      data-holiday={holidayColor ? true : undefined}
      style={holidayColor ? { '--holiday': `var(--mantine-color-${holidayColor}-6)` } : undefined}
    >
      <div className={classes.chipSlot}>
        {shift ? (
          <span className={classes.chip} style={{ backgroundColor: shift.background, color: shift.color }}>
            {value}
          </span>
        ) : value ? (
          <span className={cx(classes.chip, classes.chipUnknown)}>{value}</span>
        ) : (
          <span className={classes.plus}>+</span>
        )}
      </div>

      <select
        className={classes.shiftSelect}
        value={value}
        title={locked ? 'This month is locked' : shift?.name}
        aria-label={`Shift for ${dateKey}`}
        disabled={locked}
        onChange={(event) => onChange(employeeId, dateKey, event.target.value)}
      >
        <option value="">Clear</option>
        {!isKnown && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option.id} value={option.code}>
            {option.code} – {option.name}
          </option>
        ))}
      </select>
    </Table.Td>
  );
}

export default memo(ShiftCell);
