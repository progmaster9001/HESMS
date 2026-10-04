import * as api from '../api/holidays';
import { useResource } from './resourceStore';
import { holidaysStore, invalidate } from './stores';

const EMPTY = [];

/** Every holiday, oldest first: [{ id, name, date, type }]. */
export function useHolidays() {
  return useResource(holidaysStore, EMPTY);
}

export async function createHoliday(input) {
  const created = await api.createHoliday(input);
  await invalidate(holidaysStore);
  return created;
}

export async function updateHoliday(id, input) {
  const updated = await api.updateHoliday(id, input);
  await invalidate(holidaysStore);
  return updated;
}

export async function deleteHoliday(id) {
  await api.deleteHoliday(id);
  await invalidate(holidaysStore);
}
