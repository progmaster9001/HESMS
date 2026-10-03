import * as api from '../api/positions';
import { useResource } from './resourceStore';
import { employeeDirectoryStore, invalidate, positionsStore } from './stores';

const EMPTY = [];

export function usePositions() {
  return useResource(positionsStore, EMPTY);
}

export async function createPosition(input) {
  const created = await api.createPosition(input);
  await invalidate(positionsStore);
  return created;
}

/** A rename cascades to employees server-side, so they refetch too. */
export async function updatePosition(id, input) {
  const updated = await api.updatePosition(id, input);
  await invalidate(positionsStore, employeeDirectoryStore);
  return updated;
}

export async function deletePosition(id) {
  await api.deletePosition(id);
  await invalidate(positionsStore);
}
