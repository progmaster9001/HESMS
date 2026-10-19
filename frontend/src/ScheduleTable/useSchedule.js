import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteSchedule as deleteScheduleRequest, saveScheduleShifts, updateSchedule } from '../hooks/useSchedules';
import { shiftMapToEntries } from '../utils/transforms';
import { buildScheduleView, periodHasShifts, rosterEmployees, weekendShiftsFor } from './scheduleUtils';

const seedDraft = (employees, savedShifts) =>
  Object.fromEntries(employees.map((e) => [e.id, { ...savedShifts[e.id] }]));

// Stable fallbacks for when there's no schedule yet (!isConfigured) — module-scope constants so
// they're the same reference on every render, unlike a fresh `[]`/`{}` literal each time.
const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};
/** How many changes Undo can go back. */
const MAX_UNDO = 100;

/**
 * All editing state + derived numbers for ONE schedule record, so the UI components stay dumb
 * and only receive props.
 *
 * `schedule` is the record being edited (ScheduleTable loads it by the ?schedule= id in the URL)
 * or null when there's none — an unknown or deleted id just isn't configured. Several schedules
 * can share the same department/period (see scheduleUtils.js's schedulesForPeriod) — this hook
 * only ever concerns itself with this one.
 *
 * Shifts work in two layers: `savedShifts` is the server's data (from useShifts()). Edits made
 * here land in a local `draft` — reseeded whenever the viewed schedule actually changes — and only
 * reach the server when `save()` is called (PUT /schedules/:id/shifts, which replaces this
 * schedule's roster's shifts within its period). `isSaved` is false as soon as the draft differs
 * from what was last saved (or on load, when this schedule has nothing saved yet), and true right
 * after a successful `save()` or `deleteSchedule()`. Both are async and reject with an ApiError
 * on failure; `isSaving` is true while a save is in flight.
 *
 * A month before the current one is `isPastMonth` and, unless `unlock()` has been called,
 * `isLocked` — `setShift`/`clearShifts`/`save`/`deleteSchedule` all silently no-op while locked,
 * so the UI just needs to disable its controls to match. `unlock()`'s override only lasts for
 * this schedule; opening a different one re-locks it.
 *
 * Every unsaved change — shifts, the roster (added, removed, reordered), "Update names & positions" —
 * can be undone (`undo`, Ctrl+Z on the page) and redone (`redo`), back to what's saved; saving or
 * opening another schedule starts afresh.
 */
export default function useSchedule({
  schedule = null,
  departments = [],
  employees: allEmployees = [],
  shiftCodes = [],
  savedShifts = EMPTY_OBJECT,
  positions = EMPTY_ARRAY, // for the weekend shifts someone added to the roster starts with
} = {}) {
  const today = new Date();

  const scheduleId = schedule?.id;
  const isConfigured = Boolean(schedule);
  const year = schedule?.year;
  const month = schedule?.month;
  const period = schedule?.period;

  // Not memoized beyond the schedule/employees pair: the list is small, and this depends on
  // both together in a way that isn't worth a separate memo just to skip a cheap filter pass.
  const savedEmployees = schedule ? rosterEmployees(allEmployees, schedule.employeeIds) : EMPTY_ARRAY;

  // A month before this one is locked against edits by default — past schedules are historical
  // record, not something to keep changing. The current month and any future one stay open, so
  // scheduling ahead still works. `unlocked` is a one-visit override (see `unlock` below): it
  // resets to locked as soon as a different schedule is opened, rather than staying unlocked for
  // the rest of the session.
  const isPastMonth = isConfigured && (year < today.getFullYear() || (year === today.getFullYear() && month < today.getMonth()));

  // Draft edits, reset whenever the viewed schedule actually changes (this page never unmounts
  // between two schedules — the browser just pushes a new URL) — the "adjust state during
  // rendering" pattern, so the very first render already shows the right draft/isSaved instead of
  // flashing the old schedule's for a frame.
  const [loadedId, setLoadedId] = useState(scheduleId);
  const [draft, setDraft] = useState(() => seedDraft(savedEmployees, savedShifts));
  const [isSaved, setIsSaved] = useState(() =>
    isConfigured ? periodHasShifts(savedEmployees.map((e) => e.id), savedShifts, year, month, period) : true
  );
  // `isDirty` is "the draft has edits the server doesn't have yet" — not the same as `!isSaved`,
  // which is also true for a brand-new schedule that has simply never been saved (so Save is
  // available) even though nothing has been edited.
  const [isDirty, setIsDirty] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  // The saved shifts the draft was last seeded from — when they change underneath us (someone on
  // another device saved this schedule; see hooks/useLiveUpdates.js), the table takes the new
  // version in, but only while there are no unsaved edits here to lose.
  const [seededFrom, setSeededFrom] = useState(savedShifts);
  // Who's on it: the saved roster, or — after the Employees dialog — a changed one waiting for Save
  // (`draftRoster`, null when there's none), shown in the table and saved together with the shifts.
  const [draftRoster, setDraftRoster] = useState(null);
  // "Update names & positions" (Admins): every row shows its employee as they are now, and Save
  // keeps that on the schedule; Discard goes back to the rows it keeps.
  const [refreshRows, setRefreshRows] = useState(false);
  // Undo / redo: the unsaved state before each change (`past`, newest last) and the undone ones.
  const [past, setPast] = useState(EMPTY_ARRAY);
  const [future, setFuture] = useState(EMPTY_ARRAY);
  const rosterIds = draftRoster ?? schedule?.employeeIds ?? EMPTY_ARRAY;
  // In the roster's order, which can be rearranged by dragging (saved with Save like the rest).
  const employees = schedule ? rosterEmployees(allEmployees, rosterIds) : EMPTY_ARRAY;
  if (scheduleId !== loadedId) {
    setLoadedId(scheduleId);
    setSeededFrom(savedShifts);
    setDraftRoster(null);
    setRefreshRows(false);
    setDraft(seedDraft(savedEmployees, savedShifts));
    setIsSaved(isConfigured ? periodHasShifts(savedEmployees.map((e) => e.id), savedShifts, year, month, period) : true);
    setIsDirty(false);
    setUnlocked(false);
    setPast(EMPTY_ARRAY);
    setFuture(EMPTY_ARRAY);
  } else if (savedShifts !== seededFrom) {
    setSeededFrom(savedShifts);
    if (!isDirty && draftRoster === null) {
      // Saved elsewhere: what's here now is that, with nothing to undo.
      setPast(EMPTY_ARRAY);
      setFuture(EMPTY_ARRAY);
      setDraft(seedDraft(employees, savedShifts));
      if (isConfigured && periodHasShifts(employees.map((e) => e.id), savedShifts, year, month, period)) setIsSaved(true);
    }
  }
  const isLocked = isPastMonth && !unlocked;

  // Everything else derived from the schedule/shiftCodes/draft — the same shape buildScheduleView
  // produces for the print-from-browser path, kept in sync in one place (with the roster as it
  // stands, saved or not).
  const viewedSchedule = useMemo(
    () => (schedule && draftRoster ? { ...schedule, employeeIds: draftRoster } : schedule),
    [schedule, draftRoster]
  );
  const view = useMemo(
    () => (isConfigured ? buildScheduleView({ schedule: viewedSchedule, departments, employees: allEmployees, shiftCodes, shifts: draft }) : null),
    [isConfigured, viewedSchedule, departments, allEmployees, shiftCodes, draft]
  );

  const department = view?.department;
  const shiftByCode = view?.shiftByCode ?? EMPTY_OBJECT;
  const shiftCodesByEmployee = view?.shiftCodesByEmployee ?? EMPTY_OBJECT;
  const daysInMonth = view?.daysInMonth ?? 0;
  const monthLabel = view?.monthLabel ?? '';
  const days = view?.days ?? EMPTY_ARRAY;
  const columnHeaders = view?.columnHeaders ?? EMPTY_OBJECT;
  const rowTotals = view?.rowTotals ?? EMPTY_OBJECT;
  const footerTotals = view?.footerTotals ?? EMPTY_OBJECT;
  const columnTotals = view?.columnTotals ?? EMPTY_OBJECT;
  const timesByCode = view?.timesByCode ?? EMPTY_OBJECT;

  /* ---------- undo ---------- */

  // The unsaved state as it stands, kept for the next change to remember (updated after each render).
  const current = useRef(null);
  useEffect(() => {
    current.current = { draft, draftRoster, refreshRows, isDirty, isSaved };
  });
  /** Remembers the state as it stands, before a change. */
  const remember = useCallback(() => {
    if (!current.current) return;
    const snapshot = current.current;
    setPast((list) => [...list.slice(-(MAX_UNDO - 1)), snapshot]);
    setFuture(EMPTY_ARRAY);
  }, []);
  const restore = (snapshot) => {
    setDraft(snapshot.draft);
    setDraftRoster(snapshot.draftRoster);
    setRefreshRows(snapshot.refreshRows);
    setIsDirty(snapshot.isDirty);
    setIsSaved(snapshot.isSaved);
  };
  const undo = () => {
    if (isLocked || past.length === 0) return;
    setFuture([...future, current.current]);
    setPast(past.slice(0, -1));
    restore(past[past.length - 1]);
  };
  const redo = () => {
    if (isLocked || future.length === 0) return;
    setPast([...past, current.current]);
    setFuture(future.slice(0, -1));
    restore(future[future.length - 1]);
  };

  /* ---------- actions (stable references so memoized cells don't re-render) ---------- */

  const setShift = useCallback((employeeId, dateKey, code) => {
    if (isLocked) return;
    remember();
    setDraft((prev) => ({ ...prev, [employeeId]: { ...prev[employeeId], [dateKey]: code } }));
    setIsSaved(false);
    setIsDirty(true);
  }, [isLocked, remember]);

  /** Several cells at once ([{ employeeId, dateKey, code }]): pasting, cutting, clearing a selection. */
  const setShifts = useCallback((changes) => {
    if (isLocked || changes.length === 0) return;
    remember();
    setDraft((prev) => {
      const next = { ...prev };
      for (const { employeeId, dateKey, code } of changes) next[employeeId] = { ...next[employeeId], [dateKey]: code };
      return next;
    });
    setIsSaved(false);
    setIsDirty(true);
  }, [isLocked, remember]);

  /** Clears the days currently on screen (this schedule's draft only — nothing is saved yet). */
  const clearShifts = useCallback(() => {
    if (isLocked) return;
    remember();
    const visible = new Set(days.map((d) => d.key));
    setDraft((prev) => {
      const next = { ...prev };
      for (const employee of employees) {
        next[employee.id] = Object.fromEntries(
          Object.entries(prev[employee.id] ?? {}).filter(([key]) => !visible.has(key))
        );
      }
      return next;
    });
    setIsSaved(false);
    setIsDirty(true);
  }, [days, employees, isLocked, remember]);

  /**
   * The Employees dialog's choice, or the table's new order (ids, in order): shown in the table
   * straight away, saved with Save (the removed lose their shifts in this period then, and the added
   * start with none), or undone by Discard. The saved roster again, in its order, leaves nothing to
   * save for it.
   */
  const setRoster = useCallback((ids) => {
    if (isLocked || !schedule) return;
    remember();
    const saved = schedule.employeeIds;
    const same = ids.length === saved.length && ids.every((id, index) => id === saved[index]);
    setDraftRoster(same ? null : ids);
    const added = ids.filter((id) => !saved.includes(id));
    // The added start with their position's weekend shifts, as on a new schedule (nothing else).
    const startOf = (id) => {
      const employee = allEmployees.find((e) => e.id === id);
      return employee ? weekendShiftsFor(employee, positions, shiftCodes, days, departments) : {};
    };
    if (added.length > 0) setDraft((prev) => ({ ...prev, ...Object.fromEntries(added.map((id) => [id, startOf(id)])) }));
    setIsSaved(false);
  }, [isLocked, schedule, allEmployees, positions, shiftCodes, days, departments, remember]);

  /** Sends the draft to the API — this is what the schedule browser and the Print button see.
      Resolves true once saved (false when there's nothing it may save: a locked month);
      rejects with an ApiError if the server refuses. */
  const [isSaving, setIsSaving] = useState(false);
  const save = useCallback(async () => {
    if (isLocked || !scheduleId) return false;
    const entries = shiftMapToEntries(draft, employees.map((e) => e.id), days.map((d) => d.key));
    setIsSaving(true);
    try {
      // A changed roster first (the API clears the removed and added people's shifts in the
      // period), then the shifts of everyone now on it.
      if (draftRoster || refreshRows) {
        await updateSchedule(scheduleId, {
          signatoryIds: schedule.signatoryIds ?? [],
          notes: schedule.notes ?? '',
          ...(draftRoster && { employeeIds: draftRoster }),
          ...(refreshRows && { refreshEmployeeLines: true }),
        });
        setDraftRoster(null);
        setRefreshRows(false);
      }
      await saveScheduleShifts(scheduleId, entries);
    } finally {
      setIsSaving(false);
    }
    setIsSaved(true);
    setIsDirty(false);
    setPast(EMPTY_ARRAY);
    setFuture(EMPTY_ARRAY);
    return true;
  }, [draft, draftRoster, refreshRows, employees, days, isLocked, schedule, scheduleId]);

  /** Stages "Update names & positions": see `refreshRows`. */
  const refreshEmployeeRows = useCallback(() => {
    if (isLocked || !isConfigured) return;
    remember();
    setRefreshRows(true);
    setIsSaved(false);
  }, [isLocked, isConfigured, remember]);

  /** Permanently removes this schedule — both its shift data in this period and the schedule
      record itself (server-side), so its employees are free to be picked for a new schedule
      covering the same department/period. */
  const deleteSchedule = useCallback(async () => {
    if (isLocked || !scheduleId) return;
    await deleteScheduleRequest(scheduleId);
    setIsSaved(true);
  }, [isLocked, scheduleId]);

  /**
   * A version from the history back on the page (its roster and its shifts in this period), unsaved:
   * Save keeps it, Undo takes it back. Its name, signatories and notes stay as they are.
   */
  const loadVersion = useCallback(({ employeeIds, shifts }) => {
    if (isLocked || !schedule) return;
    remember();
    const saved = schedule.employeeIds;
    const same = employeeIds.length === saved.length && employeeIds.every((id, index) => id === saved[index]);
    setDraftRoster(same ? null : employeeIds);
    const inPeriod = new Set(days.map((d) => d.key));
    setDraft((prev) => {
      const next = { ...prev };
      for (const id of employeeIds) next[id] = Object.fromEntries(Object.entries(prev[id] ?? {}).filter(([key]) => !inPeriod.has(key)));
      for (const { employeeId, date, code } of shifts) if (inPeriod.has(date) && next[employeeId]) next[employeeId][date] = code;
      return next;
    });
    setIsSaved(false);
    setIsDirty(true);
  }, [isLocked, schedule, days, remember]);

  /** Overrides the past-month lock for this visit only — reverts as soon as a different schedule is opened. */
  const unlock = useCallback(() => setUnlocked(true), []);

  return {
    // schedule + department
    schedule, department, name: schedule?.name, year, month, period, daysInMonth, monthLabel, days, isConfigured,
    // data
    employees, employeeLines: refreshRows ? EMPTY_ARRAY : view?.employeeLines ?? EMPTY_ARRAY, shifts: draft, shiftByCode, shiftCodesByEmployee, columnHeaders,
    rowTotals, footerTotals, columnTotals, timesByCode, isSaved, isSaving,
    // unsaved: shift edits or a changed roster
    isDirty: isDirty || draftRoster !== null || refreshRows, rosterIds, rosterChanged: draftRoster !== null, rowsRefreshPending: refreshRows,
    // locking
    isPastMonth, isLocked, unlock,
    // actions
    setShift, setShifts, setRoster, clearShifts, save, deleteSchedule, refreshEmployeeRows, loadVersion,
    // undo / redo of the unsaved changes
    undo, redo, canUndo: !isLocked && past.length > 0, canRedo: !isLocked && future.length > 0,
  };
}
