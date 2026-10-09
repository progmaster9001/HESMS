import { createContext, useContext } from 'react';
import { ADMIN_ROLE } from '../constants/roles';
import { privilegesFor } from './permissions';

/**
 * Who's acting and what the access matrix (Users > Access matrix) lets their role do, shared with
 * every page so each can hide or disable its own Add / Edit / Delete controls.
 *
 *   const { add, edit, delete: canDelete } = usePermissions('departments');
 *
 * Without a provider (e.g. a page rendered on its own) the viewer counts as an Admin, so
 * everything is allowed.
 */
const PermissionsContext = createContext({ matrix: {}, role: ADMIN_ROLE, scopeIds: null, canUnlockPast: true, canFixAttendance: true });

export const PermissionsProvider = PermissionsContext.Provider;

/** `{ view, add, edit, delete }` booleans for one page (a nav key from navConfig.js). */
export function usePermissions(pageKey) {
  const { matrix, role } = useContext(PermissionsContext);
  return privilegesFor(matrix, role, pageKey);
}

/**
 * The departments the signed-in user is limited to (see permissions.js's allowedDepartmentIds):
 * `limited` says whether there's a limit at all, `allows(departmentId)` whether one department is
 * inside it, and `ids` is the Set of allowed department ids (null when not limited).
 */
export function useDepartmentScope() {
  const { scopeIds } = useContext(PermissionsContext);
  const ids = scopeIds ?? null;
  return { limited: ids !== null, ids, allows: (departmentId) => ids === null || ids.has(departmentId) };
}

/**
 * Whether the signed-in user may unlock (and so change) schedules of past months: Admins always,
 * anyone else only when ticked "Can unlock past schedules" on the Users page. The API enforces it.
 */
export function useCanUnlockPastSchedules() {
  return useContext(PermissionsContext).canUnlockPast;
}

/**
 * Whether the signed-in user may record a shift's missing clock-in or clock-out by hand (with a
 * reason): Admins always, anyone else only when ticked "Can fix attendance" on the Users page.
 */
export function useCanFixAttendance() {
  return useContext(PermissionsContext).canFixAttendance;
}

/** The raw matrix + role, for the few places (sidebar, route guard) that look at more than one page. */
export function usePermissionsState() {
  return useContext(PermissionsContext);
}
