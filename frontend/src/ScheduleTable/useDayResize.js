import { useState } from 'react';

const STORAGE_KEY = 'hhesms.scheduleTable.columnWidths';
/**
 * The table's own widths (ScheduleTable.module.css' --cell-w / --total-w), in px, and what's shown.
 * `name` (the Employee column's least width, --name-w) is null until dragged: the stylesheet's then
 * applies (narrower on a phone).
 */
export const DEFAULT_COLUMN_WIDTHS = { cell: 42, total: 68, name: null, hideName: false, hideTotals: false, hideFooter: false };
// A row is as tall as most of a day's width (ScheduleTable's DAY_ASPECT), so no narrower than makes
// a row that can still hold a name and its position.
const CELL_RANGE = [40, 140];
const TOTAL_RANGE = [44, 160];
const NAME_RANGE = [120, 2000];
// How far past its narrowest a side has to be dragged before it snaps hidden (and back out, to show
// it again), in px.
const SNAP = 60;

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
        hideName: saved.hideName === true,
        hideTotals: saved.hideTotals === true,
        hideFooter: saved.hideFooter === true,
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
 * Resizing the schedule table from the days' edges — every day keeps the same width, the edge
 * follows the pointer and the table's width stays the same:
 *   - the start edge (beside Employee): the days grow into the Employee column's room (its least
 *     width shrinks by what they gain, and so does the room it takes when there's more). Dragged on
 *     well past its narrowest, the Employee column snaps hidden — just the ID column stays — and the
 *     days fill its room; dragged back out, it returns. (Not where there's no ID column: a phone.)
 *     Dragged the other way it widens without limit: past the days' narrowest the table grows.
 *   - the end edge (beside the totals): the days grow into the totals' room the same way, and past
 *     their narrowest the totals fold to the last `keptTotalCount` (Total Working Days), the days
 *     taking the room of the rest.
 *   - the foot edge (along the top of the totals rows under the table): dragged down, those rows
 *     fold to Total manpower of the day; dragged up, they all return.
 * Double-clicking an edge goes all the way: that side folded (the days as wide as they get), or —
 * when it's folded — shown again with the days at their narrowest. These are this browser's own
 * preference, remembered across visits (localStorage). (`hideTotals` / `hideFooter` mean folded.)
 *
 * The edges are elements marked `data-resize="start" | "end" | "foot"` anywhere in the table; spread
 * the handlers and `style` on the element around it (one listener for all of them):
 *
 *   const resize = useDayResize({ dayCount, totalCount, canHideName });
 *   <div onPointerDown={resize.onPointerDown} onDoubleClick={resize.onDoubleClick}
 *        data-resizing={resize.resizing || undefined} style={resize.style}>
 *   …resize.widths.hideName / hideTotals / hideFooter say what to leave out.
 */
export default function useDayResize({ dayCount, totalCount, keptTotalCount = 1, canHideName = true }) {
  const [widths, setWidths] = useState(readSaved);
  const [resizing, setResizing] = useState(null); // 'start' | 'end' | 'foot' while dragging
  const hideName = canHideName && widths.hideName;

  const onPointerDown = (event) => {
    const handle = event.target.closest?.('[data-resize]');
    if (!handle || event.button !== 0 || dayCount === 0) return;
    event.preventDefault(); // no text selection, no select opening under the edge
    const side = handle.dataset.resize;
    const startX = event.clientX;
    const startY = event.clientY;
    // The Employee column as wide as it is on screen (it takes whatever room is left, so often more
    // than its least width); hidden, as it was last set (the stylesheet's, until dragged once).
    const nameCell = event.currentTarget.querySelector('[data-col="name"]');
    const name = nameCell
      ? nameCell.getBoundingClientRect().width
      : (widths.name ?? parseFloat(getComputedStyle(event.currentTarget).getPropertyValue('--name-w')));
    const start = { ...widths, hideName, name: clamp(Number.isFinite(name) ? name : 250, NAME_RANGE) };
    let latest = widths;

    const move = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (side === 'foot') {
        latest = { ...widths, hideFooter: start.hideFooter ? dy > -SNAP / 2 : dy > SNAP / 2 };
      } else if (side === 'start') {
        if (start.hideName) {
          latest = { ...widths, hideName: dx < SNAP };
        } else if (canHideName && start.name + dx < NAME_RANGE[0] - SNAP) {
          // Dragged well past the column's narrowest: it snaps hidden (kept as it was, to come back).
          latest = { ...widths, name: start.name, cell: start.cell, hideName: true };
        } else if (dx > 0) {
          // Widening the Employee column: the days give it their room down to their narrowest, and
          // past that the table simply grows wider (a small window: it scrolls sideways) so a long
          // name never stays cut short.
          const cell = clamp(start.cell - dx / dayCount, CELL_RANGE);
          latest = { ...widths, hideName: false, cell: round(cell), name: round(clamp(start.name + dx, NAME_RANGE)) };
        } else {
          // What the days gain the Employee column gives up.
          const cell = clamp(start.cell - dx / dayCount, CELL_RANGE);
          const nextName = clamp(start.name - (cell - start.cell) * dayCount, NAME_RANGE);
          latest = { ...widths, hideName: false, cell: round(start.cell + (start.name - nextName) / dayCount), name: round(nextName) };
        }
      } else if (start.hideTotals) {
        latest = { ...widths, hideTotals: dx > -SNAP };
      } else if (dx > (start.total - TOTAL_RANGE[0]) * totalCount + SNAP) {
        latest = { ...widths, cell: start.cell, total: start.total, hideTotals: true };
      } else {
        // What the days gain the totals give up.
        const cell = clamp(start.cell + dx / dayCount, CELL_RANGE);
        const total = clamp(start.total - ((cell - start.cell) * dayCount) / totalCount, TOTAL_RANGE);
        latest = { ...widths, hideTotals: false, cell: round(start.cell + ((start.total - total) * totalCount) / dayCount), total: round(total) };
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

  // All the way: hide that side (the days as wide as they go), or show it again with the days at
  // their narrowest.
  const onDoubleClick = (event) => {
    const side = event.target.closest?.('[data-resize]')?.dataset.resize;
    if (!side) return;
    let next = widths;
    if (side === 'foot') next = { ...widths, hideFooter: !widths.hideFooter };
    else if (side === 'start' && hideName) next = { ...widths, hideName: false, cell: CELL_RANGE[0] };
    else if (side === 'start' && canHideName) next = { ...widths, hideName: true };
    else if (side === 'end' && widths.hideTotals) next = { ...widths, hideTotals: false, cell: CELL_RANGE[0] };
    else if (side === 'end') next = { ...widths, hideTotals: true };
    setWidths(next);
    save(next);
  };

  // With the totals folded, the days take the room of the ones hidden (the Employee column keeps its
  // own); with the Employee column hidden, the day columns share whatever is left (ScheduleTable
  // leaves their width unset), so --cell-w only sets the table's least width.
  const foldedTotals = totalCount - keptTotalCount;
  const cell = widths.hideTotals && !hideName ? widths.cell + (widths.total * foldedTotals) / Math.max(dayCount, 1) : widths.cell;
  const style = {
    '--cell-w': `${round(cell)}px`,
    '--total-w': `${widths.total}px`,
    ...(widths.name != null ? { '--name-w': `${widths.name}px` } : {}),
  };

  return {
    widths: { ...widths, hideName },
    style,
    resizing,
    onPointerDown,
    onDoubleClick,
  };
}
