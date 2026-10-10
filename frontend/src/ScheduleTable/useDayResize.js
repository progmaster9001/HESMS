import { useState } from 'react';

const STORAGE_KEY = 'hhesms.scheduleTable.columnWidths';
/**
 * The table's own widths (ScheduleTable.module.css' --cell-w / --total-w), in px. `name` (the
 * Employee column's least width, --name-w) is null until dragged: the stylesheet's then applies
 * (narrower on a phone).
 */
export const DEFAULT_COLUMN_WIDTHS = { cell: 38, total: 68, name: null };
const CELL_RANGE = [30, 140];
const TOTAL_RANGE = [44, 160];
const NAME_RANGE = [120, 600];

const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));
const round = (value) => Math.round(value * 10) / 10;

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Number.isFinite(saved.cell) && Number.isFinite(saved.total)) {
      return {
        cell: clamp(saved.cell, CELL_RANGE),
        total: clamp(saved.total, TOTAL_RANGE),
        name: Number.isFinite(saved.name) ? clamp(saved.name, NAME_RANGE) : null,
      };
    }
  } catch {
    /* storage unavailable or garbled: the defaults */
  }
  return DEFAULT_COLUMN_WIDTHS;
}

function save(widths) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(widths));
  } catch {
    /* not remembered, that's all */
  }
}

/**
 * Widening (or narrowing) the day columns by dragging the outer edges of the days — every day
 * keeps the same width, and the edge follows the pointer, the table's width staying the same:
 *   - the start edge (beside Employee): the days grow into the Employee column's room (its least
 *     width shrinks by what they gain, and so does the room it takes when there's more);
 *   - the end edge (beside the totals): the days grow into the totals' room (they narrow).
 * Double-clicking an edge puts them all back. The widths are this browser's own preference,
 * remembered across visits (localStorage).
 *
 * The edges are elements marked `data-resize="start" | "end"` anywhere in the table; spread the
 * handlers and `style` on the element around it (one listener for all of them):
 *
 *   const resize = useDayResize({ dayCount, totalCount });
 *   <div onPointerDown={resize.onPointerDown} onDoubleClick={resize.onDoubleClick}
 *        data-resizing={resize.resizing || undefined} style={resize.style}>
 */
export default function useDayResize({ dayCount, totalCount }) {
  const [widths, setWidths] = useState(readSaved);
  const [resizing, setResizing] = useState(null); // 'start' | 'end' while dragging

  const onPointerDown = (event) => {
    const handle = event.target.closest?.('[data-resize]');
    if (!handle || event.button !== 0 || dayCount === 0) return;
    event.preventDefault(); // no text selection, no select opening under the edge
    const side = handle.dataset.resize;
    const startX = event.clientX;
    // The Employee column's least width as it stands (the stylesheet's, until dragged once).
    const name = widths.name ?? parseFloat(getComputedStyle(event.currentTarget).getPropertyValue('--name-w'));
    const start = { ...widths, name: Number.isFinite(name) ? name : 250 };
    let latest = widths;

    const move = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      if (side === 'start') {
        // What the days gain the Employee column gives up.
        const cell = clamp(start.cell - dx / dayCount, CELL_RANGE);
        const nextName = clamp(start.name - (cell - start.cell) * dayCount, NAME_RANGE);
        latest = { ...start, cell: round(start.cell + (start.name - nextName) / dayCount), name: round(nextName) };
      } else {
        // What the days gain the totals give up, so the edge stays under the pointer.
        const cell = clamp(start.cell + dx / dayCount, CELL_RANGE);
        const total = clamp(start.total - ((cell - start.cell) * dayCount) / totalCount, TOTAL_RANGE);
        latest = { ...widths, cell: round(start.cell + ((start.total - total) * totalCount) / dayCount), total: round(total) };
      }
      setWidths(latest);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setResizing(null);
      save(latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    setResizing(side);
  };

  const onDoubleClick = (event) => {
    if (!event.target.closest?.('[data-resize]')) return;
    setWidths(DEFAULT_COLUMN_WIDTHS);
    save(DEFAULT_COLUMN_WIDTHS);
  };

  const style = {
    '--cell-w': `${widths.cell}px`,
    '--total-w': `${widths.total}px`,
    ...(widths.name != null ? { '--name-w': `${widths.name}px` } : {}),
  };

  return { widths, style, resizing, onPointerDown, onDoubleClick };
}
