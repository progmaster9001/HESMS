import { ADMIN_ROLE } from '../constants/roles';
import { departmentScopeIds } from '../ScheduleTable/scheduleUtils';
import { NAV_SECTIONS, findNavMeta } from './navConfig';

/**
 * Privileges: what each role may do on each sidebar page. Nothing is pre-assigned — a role starts
 * with no privileges at all and an admin ticks them in Users > Access matrix. Admin is the one
 * exception: it always has everything (and can't be edited), so nobody can lock themselves out of
 * the matrix itself.
 *
 * This only gates the UI — the backend must enforce the same rules (docs/API_CONTRACT.md), so it's a
 * convenience layer, not real security.
 *
 * The matrix is `{ [role]: { [pageKey]: { view, add, edit, delete } } }`; a missing entry means
 * "not allowed". Page keys are the nav keys from navConfig.js.
 */

export const ACTIONS = ['view', 'add', 'edit', 'delete'];
export const ACTION_LABELS = { view: 'View', add: 'Add', edit: 'Edit', delete: 'Delete' };

/**
 * Home is the landing page: everyone signed in can open it, so it isn't a row in the Access matrix.
 * What's on it is, though: each card is a view-only privilege of its own (the "Home" group).
 */
const ALWAYS_OPEN_PAGES = new Set(['home']);

/**
 * Pages everyone signed in can open that still have a row in the Access matrix, for what's shared
 * on them. Settings: anyone can set this device's own preferences (animations, automatic dark
 * mode); the app-wide settings on it (sidebar branding, weather location, biometric devices) take
 * the Settings privileges - View to see them, Edit to change them.
 */
const ALWAYS_REACHABLE_PAGES = new Set(['settings']);

/** How a page reads in the Access matrix, where that differs from its sidebar label. */
const MATRIX_LABELS = { settings: 'Settings: shared (branding, weather, biometric devices)' };

/** Home's cards, in the order they appear — each shown only to roles with it ticked. */
export const HOME_SECTIONS = [
  { key: 'homeWeather', label: 'Weather' },
  { key: 'homeToday', label: 'Duties today' },
  // Not a card: shows on Duties today whether each person has clocked in (a dot on their avatar).
  { key: 'homeClockTimes', label: 'Duties today: clocked-in status' },
  { key: 'homeHolidays', label: 'Holidays' },
  { key: 'homeBirthdays', label: 'Birthdays' },
  { key: 'homePeriod', label: 'Period stats' },
  { key: 'homeTeam', label: 'Team stats' },
  { key: 'homeAttention', label: 'Matters of urgency' },
  { key: 'homeLeaveCredits', label: 'Leave credits exceeded' },
];

/** Pages with no records to add or remove — they can only be looked at or changed. */
const VIEW_EDIT_ONLY = new Set(['print', 'employeesConfig', 'settings']);

const actionsFor = (pageKey) => (VIEW_EDIT_ONLY.has(pageKey) ? ['view', 'edit'] : ACTIONS);

/**
 * Privileges that aren't a sidebar page of their own, each listed after the page it belongs to:
 * seeing an employee's attendance (their Attendance & shifts tab, punches and the clock-in
 * snackbar) is separate from seeing their basic info. View only.
 */
const EXTRA_PRIVILEGES = { employees: [{ key: 'attendance', label: 'Attendance & shifts', actions: ['view'] }] };

/** Every sidebar page (and extra privilege), grouped like the sidebar, with the actions that make sense for it. */
export const PRIVILEGE_GROUPS = [
  // Home's cards first, as Home is first in the sidebar.
  { key: 'home', label: 'Home', pages: HOME_SECTIONS.map((section) => ({ ...section, actions: ['view'] })) },
  ...NAV_SECTIONS.filter((section) => !ALWAYS_OPEN_PAGES.has(section.key)).map((section) => ({
  key: section.key,
  label: section.label,
  pages: (section.items ?? [section]).flatMap((page) => [
    { key: page.key, path: page.path, label: MATRIX_LABELS[page.key] ?? page.label, actions: actionsFor(page.key) },
    ...(EXTRA_PRIVILEGES[page.key] ?? []),
  ]),
  })),
];

const PRIVILEGE_PAGES = PRIVILEGE_GROUPS.flatMap((group) => group.pages);

export const isAdmin = (role) => role === ADMIN_ROLE;

/**
 * Department scope: a user can be limited to specific departments (set on the Users page), so the
 * employees, departments and schedules they can reach are only those inside them — what they may
 * do there (view/add/edit/delete) is still the role's matrix. A user's `scope` is
 * `{ limited: boolean, departmentIds: string[] }`. Picking a main department covers its
 * sub-departments too; Admins and users who aren't limited see everything.
 *
 * Returns the Set of department ids the user can reach, or null for "no limit".
 */
export function allowedDepartmentIds(user, departments) {
  if (!user || isAdmin(user.role) || !user.scope?.limited) return null;
  const ids = new Set();
  for (const id of user.scope.departmentIds ?? []) {
    if (!departments.some((d) => d.id === id)) continue; // a department that's since been deleted
    departmentScopeIds(departments, id).forEach((scoped) => ids.add(scoped));
  }
  return ids;
}

/**
 * The departments to show a limited user: the ones in scope, plus the parent of any in-scope
 * sub-department so it still has somewhere to hang (those parents are context only — not
 * selectable, not editable). `scopeIds` null means no limit.
 */
export function visibleDepartments(departments, scopeIds) {
  if (!scopeIds) return departments;
  return departments.filter(
    (d) => scopeIds.has(d.id) || departments.some((child) => child.parentId === d.id && scopeIds.has(child.id))
  );
}

/** Whether `role` may do `action` ('view' | 'add' | 'edit' | 'delete') on the page `pageKey`. */
export function can(matrix, role, pageKey, action) {
  if (ALWAYS_OPEN_PAGES.has(pageKey)) return action === 'view';
  if (isAdmin(role)) return true;
  return Boolean(matrix[role]?.[pageKey]?.[action]);
}

/** Every action for one page, as `{ view, add, edit, delete }` booleans. */
export function privilegesFor(matrix, role, pageKey) {
  return Object.fromEntries(ACTIONS.map((action) => [action, can(matrix, role, pageKey, action)]));
}

/** Whether `role` may open the page `pageKey` at all: viewable, or open to everyone (ALWAYS_REACHABLE_PAGES). */
const canOpen = (matrix, role, pageKey) => ALWAYS_REACHABLE_PAGES.has(pageKey) || can(matrix, role, pageKey, 'view');

/** Whether `role` may open `pathname` — the page it belongs to (e.g. /employees/emp-3 → Employees) must be viewable. */
export function canAccessPath(matrix, role, pathname) {
  const { leaf } = findNavMeta(pathname);
  return Boolean(leaf) && canOpen(matrix, role, leaf.key);
}

/** The sidebar for `role`: only pages it may open, and no group left empty. */
export function navSectionsFor(matrix, role) {
  return NAV_SECTIONS.map((section) =>
    section.items ? { ...section, items: section.items.filter((item) => canOpen(matrix, role, item.key)) } : section
  ).filter((section) => (section.items ? section.items.length > 0 : canOpen(matrix, role, section.key)));
}

/** Where to send someone who can't open the page they asked for; null if they can't open any. */
export function firstAllowedPath(matrix, role) {
  return NAV_SECTIONS.find((s) => ALWAYS_OPEN_PAGES.has(s.key))?.path ?? PRIVILEGE_PAGES.find((page) => page.path && can(matrix, role, page.key, 'view'))?.path ?? null;
}

/**
 * A new matrix with one tick changed. Ticking add/edit/delete also ticks view (you can't change a
 * page you can't open); unticking view clears the rest for the same reason.
 */
export function setPrivilege(matrix, role, pageKey, action, checked) {
  const current = matrix[role]?.[pageKey] ?? {};
  const next = { ...current, [action]: checked };
  if (checked && action !== 'view') next.view = true;
  if (!checked && action === 'view') ACTIONS.forEach((a) => (next[a] = false));
  return { ...matrix, [role]: { ...matrix[role], [pageKey]: next } };
}

/** Ticks or clears every applicable action on a set of pages at once (a section's "all" toggle). */
export function setPagePrivileges(matrix, role, pageKeys, checked) {
  return pageKeys.reduce((acc, pageKey) => {
    const page = PRIVILEGE_PAGES.find((p) => p.key === pageKey);
    return page.actions.reduce((m, action) => setPrivilege(m, role, pageKey, action, checked), acc);
  }, matrix);
}
