import { BadgeIcon, BuildingIcon, CalendarIcon, CashIcon, GearIcon, HolidayIcon, HomeIcon, PrinterIcon, PulseIcon, StethoscopeIcon, TagIcon, UserIcon, UsersIcon } from './Icons';

/**
 * The sidebar's structure, and the URL each page lives at. Each top-level
 * entry is a group with `items` (sub-pages), shown as an expandable section.
 *
 * `path` is what React Router matches and what Sidebar links to — change it
 * here and every link/redirect in the app follows. `key` is just a stable
 * React list key, independent of the URL.
 */
export const NAV_SECTIONS = [
  // Home is the landing page (the first path is DEFAULT_PATH) and is open to everyone signed in —
  // see permissions.js; what's on it still follows the user's department limit.
  { key: 'home', path: '/home', label: 'Home', icon: HomeIcon },
  {
    key: 'shift',
    label: 'Shift Management',
    icon: CalendarIcon,
    items: [
      { key: 'schedule', path: '/schedule', label: 'Schedule', icon: CalendarIcon },
      { key: 'print', path: '/print-settings', label: 'Print Settings', icon: PrinterIcon },
      { key: 'shiftCodes', path: '/shift-codes', label: 'Shift Codes', icon: TagIcon },
    ],
  },
  {
    key: 'employeeManagement',
    label: 'Employee Management',
    icon: UsersIcon,
    items: [
      { key: 'employees', path: '/employees', label: 'Employees', icon: UsersIcon },
      { key: 'departments', path: '/departments', label: 'Departments', icon: BuildingIcon },
      { key: 'positions', path: '/positions', label: 'Positions', icon: BadgeIcon },
      { key: 'salaries', path: '/salaries', label: 'Salaries', icon: CashIcon },
      { key: 'status', path: '/status', label: 'Status', icon: PulseIcon },
      { key: 'employeesConfig', path: '/employees-config', label: 'Configuration', icon: GearIcon },
    ],
  },
  // Hospital-affiliated doctors and their credentials — separate from employee records.
  { key: 'doctors', path: '/doctors', label: 'Doctors Directory', icon: StethoscopeIcon },
  { key: 'holidays', path: '/holidays', label: 'Holidays', icon: HolidayIcon },
  { key: 'users', path: '/users', label: 'Users', icon: UserIcon },
  { key: 'settings', path: '/settings', label: 'Settings', icon: GearIcon },
];

/** Every page's path, flattened, in sidebar order. The first one is the app's default route. */
export const NAV_PATHS = NAV_SECTIONS.flatMap((section) => (section.items ? section.items.map((i) => i.path) : [section.path]));
export const DEFAULT_PATH = NAV_PATHS[0];

/**
 * True when `pathname` IS `target`, or is a sub-page of it (e.g. "/employees/emp-3"
 * under "/employees"). Lets a detail route like an employee's own page still count
 * as its list page for sidebar highlighting and title purposes.
 */
export const isPathActive = (pathname, target) => pathname === target || pathname.startsWith(`${target}/`);

/**
 * Looks up the leaf whose `path` matches (or is a parent of) a URL pathname,
 * together with its parent section (null for a top-level leaf with no group).
 * Used for page titles and for auto-expanding the group that contains the
 * current page.
 */
export function findNavMeta(pathname) {
  for (const section of NAV_SECTIONS) {
    if (!section.items) {
      if (isPathActive(pathname, section.path)) return { section: null, leaf: section };
      continue;
    }
    const leaf = section.items.find((item) => isPathActive(pathname, item.path));
    if (leaf) return { section, leaf };
  }
  return { section: null, leaf: null };
}
