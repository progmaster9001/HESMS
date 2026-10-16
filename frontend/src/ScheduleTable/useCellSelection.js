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

/** `text` as one of `options`' codes (capitals aside); '' clears; null when it isn't one of them. */
function codeIn(options, text) {
  if (!text) return '';
  const match = options.find((option) => option.code.toUpperCase() === text.toUpperCase());
  return match ? match.code : null;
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
 *   Ctrl+C / Ctrl+X    copies / cuts the selected cells — as tab-separated text, so they paste into
 *                      Excel too. They're marked (`clip`: a moving dashed border, teal for copy, orange
 *                      for cut) until Esc or the next copy; a cut's cells stay until pasted, then move.
 *   Ctrl+V             pastes from the top-left selected cell; one copied cell fills every selected
 *                      one (also from Excel or another schedule)
 *   Delete/Backspace   clears the selected cells;  Esc  drops the copy / cut mark, then unselects
 *
 * A code picked from the list goes into every selected cell (when the list's cell is one of them).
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
  const [editing, setEditing] = useState(null); // { key, search, count }: the cell whose shift list is open, for how many cells
  const [clip, setClip] = useState(null); // { mode: 'copy' | 'cut', keys, text }: the cells last copied or cut
  const anchor = useRef(null); // { row, col } where a block starts (the last cell clicked)
  const cursor = useRef(null); // { row, col } of the active cell
  const dragging = useRef(false);
  const openOnClick = useRef(false); // the pointer went down on the one selected cell: its click opens the list
  const copied = useRef(null); // what was last copied here, for browsers that send no paste event
  // The latest of everything, for the handlers and the document's listeners (added once).
  const latest = useRef(null);
  useEffect(() => {
    latest.current = { employees, days, shifts, optionsOf, setShifts, locked, selected, editing, clip };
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
      const key = keyAt(cursor.current);
      const { selected: picked } = latest.current;
      setEditing({ key, search, count: picked.has(key) ? picked.size : 1 });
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
      /**
       * The shift list's choice ('' clears): into its cell, or every selected cell when it's one of
       * them (skipping anyone who can't be given that code). Ends a cut: its cells may have changed.
       */
      onPick(employeeId, dateKey, code) {
        setEditing(null);
        const { locked: readOnly, selected: picked, optionsOf: codesOf, setShifts: apply, clip: marked } = latest.current;
        if (readOnly) return;
        const key = cellKey(employeeId, dateKey);
        const keys = picked.has(key) ? [...picked] : [key];
        apply(
          keys
            .map((k) => {
              const [employee, date] = k.split('|');
              const value = codeIn(codesOf(employee), code);
              return value === null ? null : { employeeId: employee, dateKey: date, code: value };
            })
            .filter(Boolean)
        );
        if (marked?.mode === 'cut') setClip(null);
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
    /** Copies (or, `mode` 'cut', cuts) the selected cells: kept here and marked; returns them as text. */
    const copyText = (mode = 'copy') => {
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
      const text = grid.map((line) => line.join('\t')).join('\n');
      setClip({ mode, keys: new Set(picked), text });
      return text;
    };
    const clearSelected = () => {
      const { selected: picked, setShifts: apply, clip: marked } = latest.current;
      if (marked?.mode === 'cut') setClip(null);
      apply(
        [...picked].map((key) => {
          const [employeeId, dateKey] = key.split('|');
          return { employeeId, dateKey, code: '' };
        })
      );
    };
    /**
     * Pastes `grid` from the top-left selected cell. What was cut here (`text` is what it put on the
     * clipboard, or none: pasted from here) moves: its cells are cleared too, in the same change (one
     * Undo), and the mark goes.
     */
    const paste = (grid, text) => {
      const area = box();
      if (!area || grid.length === 0) return;
      const { employees: rows, days: cols, optionsOf: codesOf, setShifts: apply, clip: marked } = latest.current;
      const codeFor = (employeeId, code) => codeIn(codesOf(employeeId), code);
      const moving = marked?.mode === 'cut' && (text === undefined || text === marked.text);
      const changes = moving
        ? [...marked.keys].map((key) => {
            const [employeeId, dateKey] = key.split('|');
            return { employeeId, dateKey, code: '' };
          })
        : [];
      const put = (r, c, text) => {
        if (!rows[r] || !cols[c]) return;
        const code = codeFor(rows[r].id, text);
        if (code !== null) changes.push({ employeeId: rows[r].id, dateKey: cols[c].key, code });
      };
      if (grid.length === 1 && grid[0].length === 1) area.cells.forEach(({ r, c }) => put(r, c, grid[0][0]));
      else grid.forEach((line, r) => line.forEach((cell, c) => put(area.top + r, area.left + c, cell)));
      apply(changes);
      if (moving) setClip(null);
    };
    const active = (event) =>
      latest.current.selected.size > 0 && !latest.current.editing && !isTextField(event.target) && !String(window.getSelection?.() ?? '');

    // The keys are handled too, for a browser that sends no copy / cut / paste event outside text
    // fields: what's copied is kept here either way, and the event (when it comes) does the rest.
    let pasted = false;
    // Whether this browser sends copy / cut events here (it then holds what was copied, and pasting
    // takes the clipboard — so from Excel too). One that doesn't would paste stale text: it pastes
    // what was copied here instead.
    let clipboardEvents = false;
    const toClipboard = (mode) => (event) => {
      if (!active(event)) return;
      clipboardEvents = true;
      const text = copyText(mode);
      if (text === null) return;
      event.clipboardData?.setData('text/plain', text);
      event.preventDefault();
    };
    const onCopy = toClipboard('copy');
    const onCut = toClipboard('cut');
    const onPaste = (event) => {
      if (!active(event) || latest.current.locked) return;
      pasted = true;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (text && clipboardEvents) paste(parseCells(text), text);
      else if (copied.current) paste(copied.current);
      else if (text) paste(parseCells(text), text);
      event.preventDefault();
    };
    const onKeyDown = (event) => {
      // Esc drops the copy / cut mark first (selected cells or not).
      if (event.key === 'Escape' && latest.current.clip && !latest.current.editing && !isTextField(event.target)) {
        setClip(null);
        return;
      }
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
        if (key === 'c') copyText('copy');
        if (key === 'x' && !readOnly) copyText('cut');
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

  // The copied / cut cells with the sides of the block each draws its dashed border on.
  const clipCells = useMemo(() => {
    if (!clip) return null;
    const rowOf = new Map(employees.map((e, i) => [e.id, i]));
    const colOf = new Map(days.map((d, i) => [d.key, i]));
    const has = (r, c) => Boolean(employees[r] && days[c] && clip.keys.has(cellKey(employees[r].id, days[c].key)));
    const edges = new Map();
    for (const key of clip.keys) {
      const [employeeId, dateKey] = key.split('|');
      const r = rowOf.get(employeeId);
      const c = colOf.get(dateKey);
      if (r === undefined || c === undefined) continue;
      edges.set(key, [!has(r - 1, c) && 'top', !has(r, c + 1) && 'right', !has(r + 1, c) && 'bottom', !has(r, c - 1) && 'left'].filter(Boolean).join(' '));
    }
    return { mode: clip.mode, count: clip.keys.size, edges };
  }, [clip, employees, days]);

  return { selected, activeKey, editing, clip: clipCells, handlers };
}
