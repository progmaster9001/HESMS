import * as api from '../api/schedules';
import { useResource, useRevision } from './resourceStore';
import { invalidate, schedulesStore, shiftsStore } from './stores';
import useQuery from './useQuery';

const EMPTY_MAP = {};

/** Every schedule, keyed by id: { [id]: { id, departmentId, subDepartmentIds, year, month, period, name, employeeIds, signatoryIds } }. */
export function useSchedules() {
  return useResource(schedulesStore, EMPTY_MAP);
}

/** One schedule by id; `data` is null once a missing id has been confirmed (404), or with no id at all. */
export function useScheduleById(id) {
  const revision = useRevision(schedulesStore);
  const query = useQuery(api.getSchedule, id ?? null, { revision, enabled: Boolean(id) });
  const notFound = !id || query.error?.code === 'NOT_FOUND';
  const data = notFound ? null : query.data?.id === id ? query.data : undefined;
  return {
    ...query,
    data,
    hasData: data !== undefined,
    error: notFound ? null : query.error,
    status: notFound ? 'success' : query.status,
    isLoading: notFound ? false : query.isLoading,
  };
}

/** Assigned shifts as { [employeeId]: { 'YYYY-MM-DD': code } } (see utils/transforms.js). */
export function useShifts() {
  return useResource(shiftsStore, EMPTY_MAP);
}

/* ---------- mutations ---------- */

/** Creates a schedule (clearing `resetShiftsFor`'s shifts in that period server-side); resolves with the new record. */
export async function createSchedule(input) {
  const created = await api.createSchedule(input);
  await invalidate(schedulesStore, shiftsStore);
  return created;
}

/** Updates a schedule's signatories and notes: details = { signatoryIds, notes }. */
export async function updateSchedule(id, details) {
  const updated = await api.updateSchedule(id, details);
  await invalidate(schedulesStore, shiftsStore); // a roster change clears the removed people's shifts
  return updated;
}

/** Replaces the schedule's shifts within its period: entries = [{ employeeId, date, code }]. */
export async function saveScheduleShifts(id, entries) {
  const saved = await api.saveScheduleShifts(id, entries);
  await invalidate(shiftsStore);
  return saved;
}

export async function deleteSchedule(id) {
  await api.deleteSchedule(id);
  await invalidate(schedulesStore, shiftsStore);
}
