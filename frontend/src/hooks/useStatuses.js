import * as api from '../api/statuses';
import { useResource } from './resourceStore';
import { employeeDirectoryStore, invalidate, statusesStore } from './stores';

const EMPTY = [];

export function useStatuses() {
  return useResource(statusesStore, EMPTY);
}

export async function createStatus(input) {
  const created = await api.createStatus(input);
  await invalidate(statusesStore);
  return created;
}

/** A rename cascades to employees server-side, so they refetch too. */
export async function updateStatus(id, input) {
  const updated = await api.updateStatus(id, input);
  await invalidate(statusesStore, employeeDirectoryStore);
  return updated;
}

export async function deleteStatus(id) {
  await api.deleteStatus(id);
  await invalidate(statusesStore);
}
