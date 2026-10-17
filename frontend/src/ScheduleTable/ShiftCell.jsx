import { memo, useEffect, useState } from 'react';
import { Combobox, Table, Text, useCombobox } from '@mantine/core';
import { cx } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

/**
 * One day cell: the chosen code as a chip in that code's own colors. Clicking selects it (to copy,
 * cut, paste or clear with the keyboard — useCellSelection); its shift list opens on Enter, a
 * double-click, a second click, typing a code, or a tap on a phone (`editing`: { search to start
 * with, count of cells it fills }, or null when closed). `clip`: 'copy' / 'cut' when it's among the
 * cells last copied or cut, with `clipEdges` the sides of that block it borders.
 *
 * Wrapped in memo: `options` and `handlers` are stable, so a change re-renders only the cells it
 * touches.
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

/** The shift list: type to narrow it, ↑↓ and Enter to pick, Esc to close. */
function ShiftPicker({ value, options, search: initialSearch, count = 1, onPick, onClose, children }) {
  const [search, setSearch] = useState(initialSearch);
  const combobox = useCombobox({ onDropdownClose: onClose });
  useEffect(() => {
    combobox.openDropdown();
    combobox.focusSearchInput();
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? options.filter((o) => o.code.toLowerCase().startsWith(needle) || o.name.toLowerCase().includes(needle))
    : options;
  useEffect(() => {
    if (needle) combobox.selectFirstOption();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle]);

  return (
    <Combobox store={combobox} onOptionSubmit={(code) => onPick(code === CLEAR ? '' : code)} position="bottom-start" width={240} shadow="md" withinPortal>
      <Combobox.Target>{children}</Combobox.Target>
      <Combobox.Dropdown data-shift-picker>
        <Combobox.Search value={search} onChange={(event) => setSearch(event.currentTarget.value)} placeholder="Type a code or name" />
        {count > 1 && (
          <Text size="xs" c="dimmed" px="xs" pt={4}>
            Fills the {count} selected cells
          </Text>
        )}
        <Combobox.Options className={classes.pickerOptions}>
          {!needle && (value || count > 1) && (
            <Combobox.Option value={CLEAR}>
              <Text size="sm" c="dimmed">
                Clear
              </Text>
            </Combobox.Option>
          )}
          {shown.map((option) => (
            <Combobox.Option key={option.id} value={option.code} active={option.code === value} className={classes.pickerOption}>
              <span className={classes.chip} style={{ backgroundColor: option.background, color: option.color }}>
                {option.code}
              </span>
              <span className={classes.pickerName}>{option.name}</span>
            </Combobox.Option>
          ))}
          {shown.length === 0 && <Combobox.Empty>No shift matches</Combobox.Empty>}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

/** Whether an event happened in the cell itself (not in its shift list). */
const inCell = (event) => event.currentTarget.contains(event.target);

const CLEAR = '\u0000clear';

function ShiftCell({ employeeId, dateKey, value, shift, isWeekend, isToday, holidayColor, options, locked, edge, selected = false, active = false, editing = null, clip = null, clipEdges, handlers }) {
  const chip = (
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
  );

  return (
    <Table.Td
      className={classes.dayCell}
      data-weekend={isWeekend || undefined}
      data-today={isToday || undefined}
      data-holiday={holidayColor ? true : undefined}
      style={holidayColor ? { '--holiday': `var(--mantine-color-${holidayColor}-6)` } : undefined}
      data-day-cell
      data-cell={`${employeeId}|${dateKey}`}
      data-selected={selected || undefined}
      data-active={active || undefined}
      data-clip={clip || undefined}
      data-clip-edges={clipEdges || undefined}
      data-locked={locked || undefined}
      title={locked ? `${shift?.name ?? value ?? ''}${shift || value ? ' · ' : ''}This month is locked` : shift?.name}
      aria-label={`Shift for ${dateKey}${value ? `: ${value}` : ''}`}
      aria-selected={selected}
      // Only the cell's own: React passes on events from its shift list too (rendered elsewhere, in a portal).
      onPointerDown={(event) => inCell(event) && handlers.onPointerDown(event, employeeId, dateKey)}
      onPointerEnter={() => handlers.onPointerEnter(employeeId, dateKey)}
      onClick={(event) => inCell(event) && handlers.onClick(event)}
    >
      {editing !== null && !locked ? (
        <ShiftPicker
          value={value}
          options={options}
          search={editing.search}
          count={editing.count}
          onPick={(code) => handlers.onPick(employeeId, dateKey, code)}
          onClose={handlers.onClose}
        >
          {chip}
        </ShiftPicker>
      ) : (
        chip
      )}
      {edge && <ResizeEdge edge={edge} />}
    </Table.Td>
  );
}

export default memo(ShiftCell);
