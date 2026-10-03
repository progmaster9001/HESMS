import * as api from '../api/accessControl';
import { ADMIN_ROLE } from '../constants/roles';
import { useResource } from './resourceStore';
import { accessMatrixStore, invalidate, rolesStore, sessionStore, usersStore } from './stores';

const DEFAULT_ROLES = [ADMIN_ROLE];
const EMPTY_MATRIX = {};

/** Role names, Admin first. */
export function useRoles() {
  return useResource(rolesStore, DEFAULT_ROLES);
}

/** { [role]: { [pageKey]: { view, add, edit, delete } } } */
export function useAccessMatrix() {
  return useResource(accessMatrixStore, EMPTY_MATRIX);
}

export async function createRole(name) {
  await api.createRole(name);
  await invalidate(rolesStore);
}

/** Renames the role on users and in the matrix (server-side) — the signed-in user may hold it. */
export async function renameRole(from, to) {
  await api.renameRole(from, to);
  await invalidate(rolesStore, usersStore, accessMatrixStore, sessionStore);
}

export async function deleteRole(name) {
  await api.deleteRole(name);
  await invalidate(rolesStore, accessMatrixStore);
}

export async function updateAccessMatrix(matrix) {
  const saved = await api.updateAccessMatrix(matrix);
  await invalidate(accessMatrixStore);
  return saved;
}
