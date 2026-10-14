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
 * totals); useDayResize does the dragging. In the first / last day cell of every row (`place`
 * 'after' / 'before' the line: the one drawing it), and — `extra` — in the cell across the line
 * too (the Employee or label cell, the first total), so it's easy to grab from either side.
 */
export function ResizeEdge({ edge, place = edge === 'start' ? 'after' : 'before', extra = false }) {
  return (
    <span
      className={classes.resizeHandle}
      data-resize={edge}
      data-place={place}
      data-extra={extra || undefined}
      aria-hidden="true"
      title="Drag to widen or narrow the days · double-click to hide or show that side"
    />
  );
}

/**
 * The top edge of the totals rows under the table, draggable down to fold them into just Total
 * manpower of the day (and back up to show them all); one in every cell of their first row.
 */
export function FootEdge() {
  return (
    <span
      className={classes.footHandle}
      data-resize="foot"
      aria-hidden="true"
      title="Drag down to keep just Total manpower of the day, up to show every total row · double-click to switch"
    />
  );
}

function ShiftCell({ employeeId, dateKey, value, shift, isWeekend, isToday, options, onChange, locked, edge, selected = false, onSelect }) {
  // keep showing a code that isn't in this employee's list (e.g. assigned before it was taken away)
  const isKnown = !value || options.some((option) => option.code === value);

  return (
    <Table.Td
      className={classes.dayCell}
      data-weekend={isWeekend || undefined}
      data-today={isToday || undefined}
      data-day-cell
      data-selected={selected || undefined}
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
        // Shift / Ctrl+click select cells instead of opening the list (useCellSelection).
        onMouseDown={onSelect ? (event) => onSelect(event, employeeId, dateKey) : undefined}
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
