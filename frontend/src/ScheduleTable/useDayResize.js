import { useState } from 'react';

const STORAGE_KEY = 'hesms.scheduleTable.columnWidths';
/**
 * What's set on the schedule table, and what's shown: `name` is the Employee column's width
 * (--name-w), null until dragged (the stylesheet's then applies, narrower on a phone). The days and
 * the totals have no width of their own: they share whatever room the ID and Employee columns leave.
 */
export const DEFAULT_COLUMN_WIDTHS = { name: null, hideName: false, hideTotals: false, hideFooter: false };
// The narrowest a day (or total) column gets before the table stops shrinking and scrolls instead.
export const MIN_CELL_W = 28;
const NAME_RANGE = [120, 2000];
// How far past its narrowest a side has to be dragged before it snaps hidden (and back out, to show
// it again), in px.
const SNAP = 60;

const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));
const round = (value) => Math.round(value * 10) / 10;

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved === 'object') {
      return {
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
 * Resizing the schedule table from the days' edges. The days (and the totals, each as wide as a day)
 * fill the room the other columns leave, so nothing sits over them: whatever grows pushes them
 * narrower, whatever shrinks or folds gives them its room.
 *   - the start edge (beside Employee): follows the pointer, widening or narrowing the Employee
 *     column (never so far that the days get narrower than MIN_CELL_W). Dragged on well past its
 *     narrowest, it snaps hidden — just the ID column stays — and dragged back out, it returns. (Not
 *     where there's no ID column: a phone.)
 *   - the end edge (beside the totals): dragged on over them, the totals fold to the last
 *     `keptTotalCount` (Total Working Days); dragged back, they return.
 *   - the foot edge (along the top of the totals rows under the table): dragged down, those rows
 *     fold to Total manpower of the day; dragged up, they all return.
 * Double-clicking an edge folds that side, or shows it again. These are this browser's own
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
  // The columns sharing the room: the days and the totals shown.
  const span = dayCount + (widths.hideTotals ? keptTotalCount : totalCount);

  const onPointerDown = (event) => {
    const handle = event.target.closest?.('[data-resize]');
    if (!handle || event.button !== 0 || dayCount === 0) return;
    event.preventDefault(); // no text selection, no select opening under the edge
    const side = handle.dataset.resize;
    const startX = event.clientX;
    const startY = event.clientY;
    const box = event.currentTarget;
    // The Employee column as wide as it is on screen; hidden, as it was last set (the stylesheet's,
    // until dragged once).
    const nameCell = box.querySelector('[data-col="name"]');
    const name = nameCell ? nameCell.getBoundingClientRect().width : (widths.name ?? parseFloat(getComputedStyle(box).getPropertyValue('--name-w')));
    // At its widest it leaves the days and totals MIN_CELL_W each.
    const idWidth = box.querySelector('[data-col="id"]')?.getBoundingClientRect().width ?? 0;
    const widest = Math.max(NAME_RANGE[0], box.clientWidth - idWidth - span * MIN_CELL_W);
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
          latest = { ...widths, name: start.name, hideName: true };
        } else {
          latest = { ...widths, hideName: false, name: round(clamp(start.name + dx, [NAME_RANGE[0], widest])) };
        }
      } else if (start.hideTotals) {
        latest = { ...widths, hideTotals: dx > -SNAP };
      } else {
        latest = { ...widths, hideTotals: dx > SNAP };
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

  // All the way: fold that side, or show it again.
  const onDoubleClick = (event) => {
    const side = event.target.closest?.('[data-resize]')?.dataset.resize;
    if (!side) return;
    let next = widths;
    if (side === 'foot') next = { ...widths, hideFooter: !widths.hideFooter };
    else if (side === 'start' && hideName) next = { ...widths, hideName: false };
    else if (side === 'start' && canHideName) next = { ...widths, hideName: true };
    else if (side === 'end') next = { ...widths, hideTotals: !widths.hideTotals };
    setWidths(next);
    save(next);
  };

  const style = widths.name != null ? { '--name-w': `${widths.name}px` } : {};

  return {
    widths: { ...widths, hideName },
    style,
    resizing,
    onPointerDown,
    onDoubleClick,
  };
}
