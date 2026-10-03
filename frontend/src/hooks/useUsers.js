import * as api from '../api/users';
import { useResource } from './resourceStore';
import { invalidate, sessionStore, usersStore } from './stores';

const EMPTY = [];

/** App accounts — never includes passwords. */
export function useUsers() {
  return useResource(usersStore, EMPTY);
}

// The signed-in account may be the one that changed (role, scope, or deleted), so the session
// refreshes as well.

export async function createUser(input) {
  const created = await api.createUser(input);
  await invalidate(usersStore);
  return created;
}

export async function updateUser(id, input) {
  const updated = await api.updateUser(id, input);
  await invalidate(usersStore, sessionStore);
  return updated;
}

export async function deleteUser(id) {
  await api.deleteUser(id);
  await invalidate(usersStore, sessionStore);
}
