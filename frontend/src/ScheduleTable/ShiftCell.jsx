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
 * re-renders that one cell.
 */
/**
 * A draggable outer edge of the days (`edge`: 'start' — beside Employee — or 'end' — beside the
 * totals), in the first / last day cell of every row; useDayResize does the dragging.
 */
export function ResizeEdge({ edge }) {
  return (
    <span
      className={classes.resizeHandle}
      data-resize={edge}
      aria-hidden="true"
      title="Drag to widen or narrow the days · double-click to reset"
    />
  );
}

/**
 * The top edge of the totals rows under the table, draggable down to hide them (and back up to show
 * them); one in every cell of their first row, or the whole thin bar left while they're hidden.
 */
export function FootEdge() {
  return (
    <span
      className={classes.footHandle}
      data-resize="foot"
      aria-hidden="true"
      title="Drag down to hide the totals rows, up to show them · double-click to switch"
    />
  );
}

function ShiftCell({ employeeId, dateKey, value, shift, isWeekend, isToday, options, onChange, locked, edge }) {
  // keep showing a code that isn't in this employee's list (e.g. assigned before it was taken away)
  const isKnown = !value || options.some((option) => option.code === value);

  return (
    <Table.Td
      className={classes.dayCell}
      data-weekend={isWeekend || undefined}
      data-today={isToday || undefined}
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
      {edge && <ResizeEdge edge={edge} />}
    </Table.Td>
  );
}

export default memo(ShiftCell);
