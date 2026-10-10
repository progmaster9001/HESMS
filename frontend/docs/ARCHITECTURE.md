# Frontend architecture — backend-ready data layer

This frontend talks to the **Express/Node.js REST API + MongoDB** in `../backend`, through the
API contract in [`API_CONTRACT.md`](./API_CONTRACT.md).

```text
UI components (pages + presentational components)
        ↓  hooks: useEmployees(), useDepartments(), createEmployee(), …       src/hooks/
Data access: one function per endpoint                                         src/api/
        ↓  apiClient — the ONLY transport (fetch, session cookie)              src/api/client.js
Express  /api  →  controllers  →  services  →  MongoDB                         ../backend
```

Where the API lives is configuration (`VITE_API_URL`, see `.env.example` / `.env.development`).
The in-browser mock server that stood in for the backend during the refactor has been removed;
its sample data now lives in `backend/src/seed/` (`npm run seed`).

---

## 1. Audit (before the refactor)

All persistent data was held in `useState` in `App.jsx`, seeded from `src/data/sampleData.js`.
It was passed down as props, and every write replaced a whole collection with
`onChange(nextArray)`. Components then filtered, cascaded and generated ids themselves.

| Entity | Where it lived | Who changed it directly |
| --- | --- | --- |
| Employees | `App` state ← `sampleEmployees` | EmployeeManagement (add, position/status rename cascades), EmployeeDetail (edit, delete) |
| Departments / Positions / Salary classes / Statuses | `App` state ← seed | EmployeeManagement (CRUD, delete guards, id generation) |
| Shift codes | `App` state ← seed | ShiftCodeManager via `useShiftCodes` (controlled/uncontrolled) |
| Schedules | `App` state `{ [id]: schedule }` | ScheduleBrowser (create + clear shifts), useSchedule (delete) |
| Shifts | `App` state `{ [employeeId]: { date: code } }` | useSchedule (save/delete), ScheduleBrowser (clear on create) |
| Presets | `App` state | PresetsDialog |
| Users (with plain-text passwords) | `App` state ← `sampleUsers` | UserManagement; Login checked passwords in the browser (`Login/auth.js`) |
| Roles, access matrix | `App` state | UserManagement / AccessMatrix (rename cascaded to users and matrix) |
| Leave/overtime policy | `App` state | EmployeeManagement (Configuration view) |
| Branding, print settings | `localStorage` hooks (`useAppSettings`, `usePrintSettings`), i.e. per browser, although they are app-wide | Settings, PrintSettings |
| Session | `App` state `currentUserId` | Login, logout |

Dead files removed: `ScheduleTable/scheduleData.js` and `ShiftCodeManager/shiftCodeData.js`
(unused older seed copies), plus `src/mnt/user-data/outputs/…/printUtils.js` (a stray copy with
a broken import).

### Classification

* **Server data**, which now goes through the API: every row of the table above.
* **UI state**, which stays in React: modal open/closed, the editing draft, the selected tab,
  the employee list's search/department/status/page (kept in the URL), the year/month being
  browsed (URL), the past-month unlock, the access-matrix draft, and the schedule draft until Save.
* **Static configuration**, which stays in code: `scheduleConfig.js` (count groups, totals,
  periods), `navConfig.js`, `permissions.js` rules, `COMPLIANCE_DOCS`, colour palettes, paper
  sizes, and `constants/` (`ADMIN_ROLE`, policy defaults, protected statuses, username rules).

---

## 2. Folder structure

```text
src/
├── api/                  Data access — knows HTTP, knows nothing about React
│   ├── config.js         VITE_API_URL
│   ├── client.js         the single transport (fetch + session cookie, JSON and multipart), error normalisation
│   ├── files.js          attachment upload + view URL
│   ├── errors.js         ApiError + error codes (the error contract)
│   ├── pagination.js     page/limit defaults, the pagination contract
│   └── employees.js, departments.js, positions.js, salaryClassifications.js, statuses.js,
│       shiftCodes.js, schedules.js, shifts.js, presets.js, users.js, accessControl.js,
│       settings.js, auth.js         one function per endpoint
├── hooks/                What components use
│   ├── resourceStore.js  small shared cache (useSyncExternalStore, no library), combineResources
│   ├── stores.js         one cache per shared resource + what invalidates what
│   ├── useQuery.js       non-shared async reads (a page of employees, one employee, one schedule)
│   ├── useAsyncAction.js pending/error bookkeeping for a Save/Delete button
│   └── useEmployees.js, useDepartments.js, … useSession.js, useSettings.js
├── components/DataState.jsx     loading / error / empty / success for every page
├── constants/            roles.js, policy.js, auth.js
├── utils/
│   ├── apiErrors.js      ApiError → message / field errors for forms
│   └── transforms.js     API shape ⇄ UI shape (shift entries ⇄ map, list → by-id map)
└── EmployeeManagement/, ScheduleTable/, Home/, Settings/, …   feature folders (pages + components)
```

**Rules**

* Only `api/client.js` performs HTTP requests.
* Components get **data** only through `src/hooks/`. They may import contract *constants* from
  `src/api/` (`ERROR_CODES`, `DEFAULT_PAGE_SIZE`).
* Route-level components (Home, EmployeeManagement, EmployeeDetail, ScheduleBrowser, ScheduleTable,
  ShiftCodeManager, UserManagement, Settings, PrintSettings) call hooks and render `DataState`.
  Their child components stay prop-driven and data-source-agnostic.
* Records use `id`, never `_id`.

---

## 3. How data flows

**Reads.** Shared resources (departments, positions, statuses, the roster, shifts, schedules…)
live in small caches (`hooks/stores.js`). The first component that uses one triggers the load,
every other component shares it, and nothing reloads on every render:

```js
const { data: departments, isLoading, error, reload } = useDepartments();
```

Screen-specific reads use `useQuery` (not shared): `useEmployees(params)` (one page),
`useEmployee(id)` and `useScheduleById(id)`.

**Writes.** Every mutation is an async function next to its hook. It calls the API, then
**invalidates** the caches the server changed. Pages refetch, and anything already on screen
stays visible instead of flashing a spinner:

```js
await updatePosition(id, input);  // → PUT /positions/:id, then invalidate(positions, employees)
```

Cascades (renaming a position or status renames it on employees, deleting an employee removes their
shifts and roster entries, renaming a role moves its users and privileges) happen **on the
server**. The client only declares which caches to refresh (see `hooks/use*.js`).

**Live updates.** Changes made on other devices appear without a refresh.
`hooks/useLiveUpdates.js`, started once in `App.jsx`, keeps a Server-Sent Events connection to
`GET /api/events`. When anyone saves something, the server names the changed resources (e.g.
`schedules`, `shifts`), and this tab invalidates exactly those caches, so whatever is on screen
refetches in place.
* Every request carries the tab's `X-Client-Id`, so a tab skips notices about its own changes.
* After a dropped connection (e.g. a phone sleeping), everything is refreshed once on reconnect.
* Unsaved work is never overwritten. Forms keep their drafts, and an open schedule table takes in
  other people's shift changes only while it has no unsaved edits.

**Session.** On startup `GET /auth/me` restores the session from its HttpOnly cookie, so a
browser reload keeps you signed in. `login()` and `logout()` live in `hooks/useSession.js`, and
logout clears every cache.

**Attachments.** A browser `File` can't travel inside JSON. When an employee is saved,
`hooks/useEmployees.js` first uploads any new `File` (`POST /files`) and stores the returned
`{ fileId, name, size, type }` in its place. `EmployeeManagement/useObjectUrl.js` previews either kind:
a local object URL for a just-picked file, or `GET /files/:id` for a stored one.

---

## 4. The backend

All data is persisted by `../backend` (see its README for setup and the full endpoint reference).
It enforces every rule the UI only previews, as well as some the UI can't check: validation (422 with
`fields`), uniqueness, referential integrity (409), cascades, leave-credit limits, the access matrix
on writes, and department scope. Branding and print settings are organisation-wide records shared by
every client.

For development, `npm run seed -- --stress=50` in the backend adds 50 extra employees per department
for layout testing.

---

## 5. Pagination

* `GET /employees?page=&limit=&search=&department=&status=&departmentIds=` returns
  `{ data, pagination: { page, limit, total, totalPages, hasNextPage, hasPreviousPage } }`.
* The Employees list (`EmployeeList.jsx`) requests **one page at a time**. Search, filters and page
  live in the URL (`?q=&department=&status=&page=`), search is debounced (300 ms), changing a
  filter resets to page 1, and the previous page stays visible (dimmed) while the next loads.
* Search and filtering moved out of the component (`filterEmployees` was deleted) and into the
  server, where they now run.
* `getAllEmployees()` pages through the same endpoint for the few features that still need the
  whole roster (see technical debt). No endpoint returns "everything".

---

## 6. Loading, error, empty

`components/DataState.jsx` gives every data-driven page the same four states. A spinner shows
until all required resources have data. A red alert shows the server's message with **Try again**
(which reloads only what failed). An empty message renders when there's nothing to show. Otherwise
the content fades in. A refetch after a save doesn't count as loading. The Employees table handles
its own states inline, so the toolbar and filters stay usable.

---

## 7. Forms and server validation

Forms keep their instant client-side checks for feedback while typing. On submit they `await` the
API, and a rejection maps back onto the form:

* `VALIDATION_ERROR` + `fields` → messages under the matching inputs (`getFieldErrors`);
* anything else (409, 500, network) → an alert above the buttons (`getErrorMessage`);
* Save buttons show a spinner while pending.

This covers EmployeeForm, ShiftCodeForm, the user form, the role editor, CreateScheduleForm,
PresetsDialog, Department/Position/Salary/Status managers, policy configuration and the schedule
Save/Delete. Delete failures show an alert on the list.

---

## 8. Running it locally

1. In `../backend`, run `npm run db:dev`, then `npm run seed` once, then `npm run dev`. See the
   backend README.
2. Here, run `npm run dev`. `.env.development` sets `VITE_API_URL=/api`, and the Vite dev server
   forwards `/api` to the backend (`vite.config.js`, target `DEV_API_PROXY_TARGET`, default
   `http://localhost:5000`). The browser only ever talks to the dev server, so there's no CORS, and
   the app also works from a phone on the same Wi-Fi at `http://<this PC's IP>:5173`. Only port
   5173 needs to be allowed through the PC's firewall.

In production, either set `VITE_API_URL` to the API's URL, or serve both from one origin and leave it
unset (it defaults to `/api`).

---

## 9. Technical debt and open concerns

| # | Concern | Why it matters | Suggested fix |
| --- | --- | --- | --- |
| 1 | **Whole-roster and all-shifts loads** (`useEmployeeDirectory`, `useShifts`) feed Home stats, schedule pickers, usage counts, leave-credit balances and the duplicate-ID check | Fine for hundreds of employees, but grows with history | Server endpoints: dashboard summary, `employeeCount` on departments/positions/statuses, leave balance on the employee, roster queries per department, shifts by date range (`GET /shifts?from&to` already exists) |
| 2 | **Employees reference position and status by name** | Renames need cascades; history entries keep old names | Store `positionId`/`statusId`; resolve names in `utils/transforms.js` |
| 3 | ~~File attachments as `File` objects in JSON~~ | **Resolved:** uploaded via `POST /files` (GridFS) before saving | — |
| 4 | ~~Department scope / access matrix only in the browser~~ | **Resolved for writes:** the backend enforces both from the session. Reads aren't scoped yet | Scope list reads server-side |
| 5 | ~~Leave-credit overages only checked client-side~~ | **Changed:** overages are allowed — the schedule saves, the balance goes negative, and Home's "Leave credits exceeded" card shows who is over | — |
| 6 | **Branding/print settings save on every change** (optimistic `PUT`) | Many requests while dragging a slider or typing a name | Debounce in `useSettings.js`, or switch those pages to a Save button |
| 7 | **No concurrency control** | Two editors: last write wins | `updatedAt`/ETag + 409 on mismatch |
| 8 | `AnimatedOutlet` (pre-existing) uses `AnimatePresence mode="wait"` | New pages appear only after the old one's exit animation, and never in a background tab | Same approach as `DataState`: don't gate content on exit |
| 9 | Pre-existing lint error in `ScheduleTable/SchedulePrint.jsx` (`set-state-in-effect`) | Unrelated to this refactor; left as is | Derive "printing" from `requestId` instead of an effect |
