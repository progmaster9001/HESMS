import { useEffect, useMemo, useRef, useState } from 'react';

export const cellKey = (employeeId, dateKey) => `${employeeId}|${dateKey}`;

/** Text fields keep their own keys, copy and paste. */
const isTextField = (element) =>
  element instanceof HTMLElement && (element.isContentEditable || (element.tagName === 'INPUT' && element.type !== 'checkbox') || element.tagName === 'TEXTAREA');

/** "AM\tPM\nOFF\t" (as a spreadsheet copies it) → [['AM', 'PM'], ['OFF', '']]. */
function parseCells(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => line.split('\t').map((cell) => cell.trim()));
}

const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/**
 * The day cells as a spreadsheet: clicking a cell selects it (the shift list doesn't open), so cells
 * can be copied, cut, pasted and cleared with the keyboard.
 *
 *   click / drag       selects a cell / a block of cells
 *   Shift+click        every cell from the last one clicked to this one;  Ctrl/⌘+click adds or removes one
 *   ←↑→↓               moves;  Shift+arrows grows the block
 *   Enter, a double-click, clicking the cell again, or typing a code
 *                      opens the shift list (typing starts its search);  on a phone a tap opens it
 *   Ctrl+C / Ctrl+X    copies the selected cells (cut also clears them) — as tab-separated text, so
 *                      they paste into Excel too
 *   Ctrl+V             pastes from the top-left selected cell; one copied cell fills every selected
 *                      one (also from Excel or another schedule)
 *   Delete/Backspace   clears the selected cells;  Esc  unselects
 *
 * A pasted code an employee can't be given (not one of their shift codes) is skipped. Nothing changes
 * while `locked`, except copying. Clicking anywhere but the day cells (or the shift list) unselects.
 *
 *   const cells = useCellSelection({ employees, days, shifts, optionsOf, setShifts, locked });
 *   <ShiftCell selected={cells.selected.has(key)} active={cells.activeKey === key}
 *     editing={cells.editing?.key === key ? cells.editing.search : null} handlers={cells.handlers} … />
 */
export default function useCellSelection({ employees, days, shifts, optionsOf, setShifts, locked }) {
  const [selected, setSelected] = useState(() => new Set());
  const [activeKey, setActiveKey] = useState(null); // the cell the arrows move from
  const [editing, setEditing] = useState(null); // { key, search }: the cell whose shift list is open
  const anchor = useRef(null); // { row, col } where a block starts (the last cell clicked)
  const cursor = useRef(null); // { row, col } of the active cell
  const dragging = useRef(false);
  const openOnClick = useRef(false); // the pointer went down on the one selected cell: its click opens the list
  const copied = useRef(null); // what was last copied here, for browsers that send no paste event
  // The latest of everything, for the handlers and the document's listeners (added once).
  const latest = useRef(null);
  useEffect(() => {
    latest.current = { employees, days, shifts, optionsOf, setShifts, locked, selected, editing };
  });

  const handlers = useMemo(() => {
    const posOf = (employeeId, dateKey) => {
      const { employees: rows, days: cols } = latest.current;
      return { row: rows.findIndex((e) => e.id === employeeId), col: cols.findIndex((d) => d.key === dateKey) };
    };
    const keyAt = ({ row, col }) => {
      const { employees: rows, days: cols } = latest.current;
      return rows[row] && cols[col] ? cellKey(rows[row].id, cols[col].key) : null;
    };
    const block = (a, b) => {
      const keys = new Set();
      for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r += 1) {
        for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c += 1) {
          const key = keyAt({ row: r, col: c });
          if (key) keys.add(key);
        }
      }
      return keys;
    };
    const setCursor = (pos) => {
      cursor.current = pos;
      setActiveKey(keyAt(pos));
    };
    const open = (search = '') => {
      if (latest.current.locked || !cursor.current) return;
      setEditing({ key: keyAt(cursor.current), search });
    };
    /** Moves to `pos` (kept inside the table): alone, or — `extend` — growing the block from the anchor. */
    const moveTo = (pos, extend) => {
      const { employees: rows, days: cols } = latest.current;
      const next = { row: Math.max(0, Math.min(rows.length - 1, pos.row)), col: Math.max(0, Math.min(cols.length - 1, pos.col)) };
      if (extend && anchor.current) setSelected(block(anchor.current, next));
      else {
        anchor.current = next;
        setSelected(new Set([keyAt(next)]));
      }
      setCursor(next);
      requestAnimationFrame(() => document.querySelector(`[data-cell="${keyAt(next)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    };

    return {
      posOf,
      moveTo,
      open,
      onPointerDown(event, employeeId, dateKey) {
        if (event.button !== 0) return;
        const pos = posOf(employeeId, dateKey);
        if (pos.row === -1 || pos.col === -1) return;
        const key = cellKey(employeeId, dateKey);
        const { selected: picked } = latest.current;
        if (event.shiftKey && anchor.current) {
          setSelected(block(anchor.current, pos));
          setCursor(pos);
          return;
        }
        if (event.ctrlKey || event.metaKey) {
          anchor.current = pos;
          setCursor(pos);
          setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          });
          return;
        }
        // Clicking the one selected cell again opens its list (on a phone, a tap does: onClick).
        const again = picked.size === 1 && picked.has(key) && cursor.current && keyAt(cursor.current) === key;
        anchor.current = pos;
        setCursor(pos);
        setSelected(new Set([key]));
        openOnClick.current = again;
        dragging.current = !again && event.pointerType === 'mouse';
      },
      /**
       * Opens the list on the click (not as the pointer goes down, which the list would take for a
       * click outside it): the second click on a cell, or a tap on a phone (a click from touch — not a
       * scroll).
       */
      onClick(event) {
        const touch = event.nativeEvent?.pointerType === 'touch' || event.nativeEvent?.sourceCapabilities?.firesTouchEvents;
        if (openOnClick.current || touch) open();
        openOnClick.current = false;
      },
      onPointerEnter(employeeId, dateKey) {
        if (!dragging.current || !anchor.current) return;
        const pos = posOf(employeeId, dateKey);
        setSelected(block(anchor.current, pos));
        setCursor(pos);
      },
      /** The shift list's choice ('' clears). */
      onPick(employeeId, dateKey, code) {
        setEditing(null);
        if (!latest.current.locked) latest.current.setShifts([{ employeeId, dateKey, code }]);
      },
      onClose() {
        setEditing(null);
      },
    };
  }, []);

  useEffect(() => {
    /** The selection's bounding box, and the cells picked in it. */
    const box = () => {
      const { employees: rows, days: cols, selected: picked } = latest.current;
      const cells = [];
      rows.forEach((e, r) => cols.forEach((d, c) => picked.has(cellKey(e.id, d.key)) && cells.push({ r, c })));
      if (cells.length === 0) return null;
      const top = Math.min(...cells.map((x) => x.r));
      const left = Math.min(...cells.map((x) => x.c));
      return { cells, top, left, bottom: Math.max(...cells.map((x) => x.r)), right: Math.max(...cells.map((x) => x.c)) };
    };
    const copyText = () => {
      const area = box();
      if (!area) return null;
      const { employees: rows, days: cols, shifts: all, selected: picked } = latest.current;
      const grid = [];
      for (let r = area.top; r <= area.bottom; r += 1) {
        const line = [];
        for (let c = area.left; c <= area.right; c += 1) {
          const key = cellKey(rows[r].id, cols[c].key);
          line.push(picked.has(key) ? all[rows[r].id]?.[cols[c].key] ?? '' : '');
        }
        grid.push(line);
      }
      copied.current = grid;
      return grid.map((line) => line.join('\t')).join('\n');
    };
    const clearSelected = () => {
      const { selected: picked, setShifts: apply } = latest.current;
      apply(
        [...picked].map((key) => {
          const [employeeId, dateKey] = key.split('|');
          return { employeeId, dateKey, code: '' };
        })
      );
    };
    const paste = (grid) => {
      const area = box();
      if (!area || grid.length === 0) return;
      const { employees: rows, days: cols, optionsOf: codesOf, setShifts: apply } = latest.current;
      // A code as one of this employee's ('' clears); null when they can't be given it.
      const codeFor = (employeeId, text) => {
        if (!text) return '';
        const match = codesOf(employeeId).find((option) => option.code.toUpperCase() === text.toUpperCase());
        return match ? match.code : null;
      };
      const changes = [];
      const put = (r, c, text) => {
        if (!rows[r] || !cols[c]) return;
        const code = codeFor(rows[r].id, text);
        if (code !== null) changes.push({ employeeId: rows[r].id, dateKey: cols[c].key, code });
      };
      if (grid.length === 1 && grid[0].length === 1) area.cells.forEach(({ r, c }) => put(r, c, grid[0][0]));
      else grid.forEach((line, r) => line.forEach((text, c) => put(area.top + r, area.left + c, text)));
      apply(changes);
    };
    const active = (event) =>
      latest.current.selected.size > 0 && !latest.current.editing && !isTextField(event.target) && !String(window.getSelection?.() ?? '');

    // The keys are handled too, for a browser that sends no copy / cut / paste event outside text
    // fields: what's copied is kept here either way, and the event (when it comes) does the rest.
    let pasted = false;
    let cut = false;
    const onCopy = (event) => {
      if (!active(event)) return;
      const text = copyText();
      if (text === null) return;
      event.clipboardData?.setData('text/plain', text);
      event.preventDefault();
    };
    const onCut = (event) => {
      if (!active(event)) return;
      onCopy(event);
      cut = true;
      if (!latest.current.locked) clearSelected();
    };
    const onPaste = (event) => {
      if (!active(event) || latest.current.locked) return;
      pasted = true;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      paste(text ? parseCells(text) : copied.current ?? []);
      event.preventDefault();
    };
    const onKeyDown = (event) => {
      if (!active(event)) return;
      const { locked: readOnly } = latest.current;
      if (ARROWS[event.key] && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        const [dr, dc] = ARROWS[event.key];
        const from = cursor.current ?? { row: 0, col: 0 };
        handlers.moveTo({ row: from.row + dr, col: from.col + dc }, event.shiftKey);
        return;
      }
      if (event.key === 'Escape') {
        setSelected(new Set());
        setActiveKey(null);
        cursor.current = null;
        return;
      }
      if ((event.key === 'Enter' || event.key === 'F2') && !readOnly) {
        event.preventDefault();
        handlers.open();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !readOnly) {
        event.preventDefault();
        clearSelected();
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase();
        if (key === 'c') copyText();
        if (key === 'x') {
          copyText();
          cut = false;
          setTimeout(() => {
            if (!cut && !latest.current.locked) clearSelected();
          }, 0);
        }
        if (key === 'v' && !readOnly) {
          pasted = false;
          setTimeout(() => {
            if (!pasted && copied.current) paste(copied.current);
          }, 0);
        }
        return;
      }
      // Typing a code opens the list with it in the search.
      if (event.key.length === 1 && !event.altKey && /\S/.test(event.key) && !readOnly) {
        event.preventDefault();
        handlers.open(event.key);
      }
    };
    // Clicking anywhere but a day cell, the shift list or a dialog unselects.
    const onPointerDown = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-day-cell], [data-shift-picker], [role="dialog"]')) return;
      if (latest.current.selected.size > 0) {
        setSelected(new Set());
        setActiveKey(null);
        cursor.current = null;
      }
    };
    const onPointerUp = () => {
      dragging.current = false;
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [handlers]);

  return { selected, activeKey, editing, handlers };
}
