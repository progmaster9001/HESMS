import { useCallback, useEffect, useRef, useState } from 'react';

const keyOf = (employeeId, dateKey) => `${employeeId}|${dateKey}`;

/** Text fields keep their own copy, paste and Delete. */
const isTextField = (element) =>
  element instanceof HTMLElement && (element.isContentEditable || (element.tagName === 'INPUT' && element.type !== 'checkbox') || element.tagName === 'TEXTAREA');

/** "AM\tPM\nOFF\t" (as a spreadsheet copies it) → [['AM', 'PM'], ['OFF', '']]. */
function parseCells(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => line.split('\t').map((cell) => cell.trim()));
}

/**
 * Selecting day cells and copying, cutting, pasting and clearing them, as in a spreadsheet:
 *
 *   click             one cell (its list opens, as before)
 *   Shift+click       every cell from the last one clicked to this one
 *   Ctrl/⌘+click      adds or removes one cell
 *   Ctrl+C / Ctrl+X   copies the selected cells (cut also clears them) — as tab-separated text, so
 *                     they paste into Excel too
 *   Ctrl+V            pastes from the top-left selected cell; one copied cell fills every selected one
 *                     (also from Excel or another schedule)
 *   Delete/Backspace  clears the selected cells;  Esc  unselects (except closing a cell's list)
 *
 * A pasted code an employee can't be given (not one of their shift codes) is skipped. Nothing
 * changes while `locked`, except copying. Clicking anywhere outside the day cells unselects.
 *
 *   const selection = useCellSelection({ employees, days, shifts, optionsOf, setShifts, locked });
 *   <ShiftCell selected={selection.selected.has(key)} onSelect={selection.onSelect} … />
 */
export default function useCellSelection({ employees, days, shifts, optionsOf, setShifts, locked }) {
  const [selected, setSelected] = useState(() => new Set());
  const anchor = useRef(null); // { row, col } of the last cell clicked
  const copied = useRef(null); // what was last copied here, for browsers that keep a paste from a page
  // The latest of everything, for the document's listeners (added once).
  const latest = useRef(null);
  useEffect(() => {
    latest.current = { employees, days, shifts, optionsOf, setShifts, locked, selected };
  });

  const onSelect = useCallback((event, employeeId, dateKey) => {
    const { employees: rows, days: cols } = latest.current;
    const row = rows.findIndex((e) => e.id === employeeId);
    const col = cols.findIndex((d) => d.key === dateKey);
    if (row === -1 || col === -1) return;
    if (event.shiftKey && anchor.current) {
      event.preventDefault(); // no list: this only selects
      const next = new Set();
      for (let r = Math.min(anchor.current.row, row); r <= Math.max(anchor.current.row, row); r += 1) {
        for (let c = Math.min(anchor.current.col, col); c <= Math.max(anchor.current.col, col); c += 1) {
          if (rows[r] && cols[c]) next.add(keyOf(rows[r].id, cols[c].key));
        }
      }
      setSelected(next);
      return;
    }
    anchor.current = { row, col };
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      setSelected((prev) => {
        const next = new Set(prev);
        const key = keyOf(employeeId, dateKey);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      return;
    }
    setSelected(new Set([keyOf(employeeId, dateKey)]));
  }, []);

  useEffect(() => {
    /** The selection's rows and columns: its bounding box, and whether each cell in it is picked. */
    const box = () => {
      const { employees: rows, days: cols, selected: picked } = latest.current;
      const cells = [];
      rows.forEach((e, r) => cols.forEach((d, c) => picked.has(keyOf(e.id, d.key)) && cells.push({ r, c })));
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
          const key = keyOf(rows[r].id, cols[c].key);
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
    const active = (event) => latest.current.selected.size > 0 && !isTextField(event.target) && !String(window.getSelection?.() ?? '');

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
      if (event.key === 'Escape') {
        // Not when it closes a cell's list: the cell stays picked, ready for Ctrl+V.
        if (!(event.target instanceof HTMLSelectElement)) setSelected(new Set());
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !latest.current.locked) {
        event.preventDefault();
        clearSelected();
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'c') copyText();
      if (key === 'x') {
        copyText();
        cut = false;
        setTimeout(() => {
          if (!cut && !latest.current.locked) clearSelected();
        }, 0);
      }
      if (key === 'v' && !latest.current.locked) {
        pasted = false;
        setTimeout(() => {
          if (!pasted && copied.current) paste(copied.current);
        }, 0);
      }
    };
    // Clicking anywhere but a day cell (or a dialog over the page) unselects.
    const onPointerDown = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-day-cell], [role="dialog"]')) return;
      if (latest.current.selected.size > 0) setSelected(new Set());
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);

  return { selected, onSelect };
}
