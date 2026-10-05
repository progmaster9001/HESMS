# REST API contract

> **Status: implemented** by the Express + MongoDB backend in `../backend`. Its README has the
> full endpoint reference, including query-parameter and validation details. This file is the
> contract both sides are built against. The backend also adds `GET /health`, `POST /files` /
> `GET /files/:id` (attachments), and `sortBy`/`sortOrder` on `GET /employees`.

The frontend's only HTTP code is `src/api/client.js`. Each resource module in `src/api/` maps
one-to-one onto the routes below.

---

## Conventions

| Topic | Rule |
| --- | --- |
| Base URL | `VITE_API_URL`, e.g. `http://localhost:5000/api`. All paths below are relative to it. |
| Format | JSON request and response bodies (`Content-Type: application/json`). |
| Identifiers | Every record has a string `id`. **Never `_id`.** The backend maps MongoDB's `_id` ⇄ `id` in its serializer, so no Mongo detail reaches the client. |
| Single record | `{ "data": { ... } }` |
| List | `{ "data": [ ... ] }` |
| Paginated list | `{ "data": [ ... ], "pagination": { ... } }` (see below) |
| Create | `201` with `{ "data": <created record> }`. The server assigns `id`; clients never send one. |
| Update | `200` with `{ "data": <updated record> }`. `PUT` sends the full editable record. |
| Delete | `204 No Content` |
| Dates | Calendar dates are `YYYY-MM-DD` strings (no time zone). Months in schedule records are **0-based** (`0` = January), matching the UI. |
| Auth | Session-based. `/auth/login` establishes it, and every other route except `GET /settings/branding` requires it (cookie or bearer token, chosen when the backend is built). |

### Pagination contract

Request query parameters:

| Param | Type | Default | Notes |
| --- | --- | --- | --- |
| `page` | integer ≥ 1 | `1` | |
| `limit` | integer 1–100 | `20` | The server clamps anything larger to 100. |

Response:

```json
{
  "data": [ { "id": "emp-1", "...": "..." } ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 143,
    "totalPages": 8,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

A `page` past the last page returns an empty `data` array, with `pagination.total` still correct.

### Error contract

Every non-2xx response has this body:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Unable to save employee",
    "fields": { "idNo": "ID number already in use" }
  }
}
```

| HTTP | `code` | When | `fields`? |
| --- | --- | --- | --- |
| 400 | `BAD_REQUEST` | Malformed body or query | optional |
| 401 | `UNAUTHORIZED` | No/expired session, wrong credentials | – |
| 403 | `FORBIDDEN` | Role or department scope forbids it | – |
| 404 | `NOT_FOUND` | Unknown id | – |
| 409 | `CONFLICT` | Delete blocked by references (e.g. a department that still has employees) or a protected record | – |
| 422 | `VALIDATION_ERROR` | Field-level validation failed | **yes**: `{ [fieldName]: message }` |
| 429 | `TOO_MANY_REQUESTS` | Too many failed sign-in attempts (`POST /auth/login`); see `Retry-After` | – |
| 500 | `INTERNAL_ERROR` | Anything else | – |

The client adds one code of its own, `NETWORK_ERROR`, when the server can't be reached. Forms
map `fields` straight onto their inputs. The field names are the same keys used in the request
body.

---

## Auth

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ username, password }` | `{ data: User }`, 401 for wrong credentials, or 403 "User deactivated. Please contact the system administrator." for a deactivated account (only once the password is right) |
| POST | `/auth/logout` | – | 204 |
| GET | `/auth/me` | – | `{ data: User }` or 401 (used on startup to restore a session) |

## Live updates

| Method | Path | Response |
| --- | --- | --- |
| GET | `/events` | Server-Sent Events stream. After every successful write: `event: change`, `data: { resources: [...], by }`. `resources` uses the frontend cache names (`employees`, `schedules`, `shifts`, …), and `by` is the writer's `X-Client-Id` request header. The stream carries names only; clients refetch the data. 401 without a session |

Every request should send `X-Client-Id` (a random id per browser tab) so a tab can recognise its
own changes.

## Employees

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/employees` | **Paginated.** Filters: `search` (name, ID no., position, address; case-insensitive), `department` (a department id; a main department also matches its sub-departments), `status` (status name), `departmentIds` (comma-separated allow-list; see the security note) |
| GET | `/employees/:id` | |
| GET | `/employees/:id/photo` | ID picture for avatars (image only); visible wherever the employee's name is, department scope applies; 404 if none |
| POST | `/employees` | 422 with `fields` (e.g. `idNo` already in use, `firstName` required) |
| PUT | `/employees/:id` | Same validation |
| DELETE | `/employees/:id` | Also deletes the employee's shifts and removes them from schedule and preset rosters |

`Employee`:
`{ id, idNo, firstName, middleName, lastName, name, departmentId, previousDepartmentId, position, sex, dateOfBirth, address, email, mobileNumber, dateHired, status, statusDate, licenseNumber, licenseValidUntil, leaveCredits, statusHistory[], positionHistory[], licenseHistory[], leaveCreditHistory[], idPicture, complianceDocs{}, otherAttachments[], shiftCodeIds[], shiftRanges[] }`

* `name` is the display name (`firstName middleName lastName`).
* `shiftCodeIds` are the shift codes the employee can be given in a schedule (the Shifts button on
  their form). Not sent on PUT = unchanged. Deleting a shift code removes it from everyone.
* `shiftRanges` (`[{ shiftCodeId, rangeId }]`) are which time ranges of those codes they work, one or
  more per code; attendance is checked against these. Sent: times of codes they don't have are
  dropped, an unknown time is refused, and every code with time ranges needs at least one (422
  `shiftRanges`). Not sent: the current ones, plus every time of a code new to them. When a shift
  code's times are edited, removed times are taken off everyone, and anyone left with none of that
  code's times gets all of them.
* `email` and `mobileNumber` are optional. The mobile number is accepted in any common Philippine
  form (`0917 123 4567`, `+63 917 123 4567`, `917 123 4567`) and stored as 11 digits, `09171234567`.
  Like the address, they're left out of the directory view for roles without employees view.
* `position` and `status` currently reference positions and statuses **by name** (legacy). See the
  technical-debt notes in `docs/ARCHITECTURE.md`.
* `idPicture`, `complianceDocs.*` and `otherAttachments[].file` are `null` or a stored file
  `{ fileId, name, size, type }`. Upload the file first with `POST /files` (multipart, field `file`;
  images or PDF, ≤ 10 MB), then view it at `GET /files/:id`.

## Departments

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/departments` | Ordered so that each main department is followed by its sub-departments |
| POST | `/departments` | `{ name, parentId }`. 422 when `name` is a duplicate |
| PUT | `/departments/:id` | `{ name, parentId }` |
| DELETE | `/departments/:id` | 409 while it has employees or sub-departments |

`Department`: `{ id, name, parentId }` (`parentId` is `''` for a main department).

## Positions

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/positions` | |
| POST | `/positions` | `{ name, suffix, requiresLicense, canSign, departmentId, salaryClassificationId }` |
| PUT | `/positions/:id` | Renaming also renames `position` on every employee holding it |
| DELETE | `/positions/:id` | 409 while any employee holds it |

## Salary classifications

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/salary-classifications` | |
| POST | `/salary-classifications` | `{ name, amount }` |
| PUT | `/salary-classifications/:id` | |
| DELETE | `/salary-classifications/:id` | 409 while any position uses it |

## Statuses

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/statuses` | |
| POST | `/statuses` | `{ name, color, includedInScheduling, assignablePositionDepartment }` |
| PUT | `/statuses/:id` | Renaming also renames `status` on every employee holding it |
| DELETE | `/statuses/:id` | 409 for the protected `Active`/`Resigned`, or while in use |

## Shift codes

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/shift-codes` | |
| POST | `/shift-codes` | 422 when `code` is a duplicate |
| PUT | `/shift-codes/:id` | |
| DELETE | `/shift-codes/:id` | |

`ShiftCode`: `{ id, name, code, background, color, group, period, isHoliday, consumesLeaveCredit, value, ranges: [{ id, start, end }] }`. Shift codes don't belong to departments: each employee has the codes they can be given (`shiftCodeIds`)

## Schedules and shifts

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/schedules` | Optional filters: `year`, `month`, `period`, `departmentId` |
| GET | `/schedules/:id` | |
| POST | `/schedules` | `{ departmentId, year, month, period, name, employeeIds, signatoryIds, resetShiftsFor }`. 422 if `name` is already used by another schedule **in the same period** (same `year`, `month` and `period`; other periods may reuse it) or an employee is already on another schedule for that period. `resetShiftsFor` is a list of employee ids whose existing shifts in this period are cleared, so the new schedule starts blank |
| PUT | `/schedules/:id` | `{ signatoryIds, notes }`: what can change after creation. Same signatory rules as POST; `notes` up to 1000 characters (printed under the table and legend). Locked for a past month like the shifts |
| PUT | `/schedules/:id/shifts` | `{ shifts: [{ employeeId, date, code }] }`. Replaces **all** shifts of the schedule's roster within the schedule's period. Entries outside the period or roster → 422 |
| DELETE | `/schedules/:id` | Also clears the roster's shifts within the period |
| GET | `/shifts` | Optional filters: `from`, `to` (inclusive `YYYY-MM-DD`), `employeeId`. Returns `{ data: [{ employeeId, date, code }] }` |

`Schedule`: `{ id, departmentId, year, month, period, name, employeeIds[], signatoryIds[], notes }`
(`period` is `1` for days 1–15 and `2` for day 16 to month end).

## Presets (saved rosters)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/presets` | |
| POST | `/presets` | `{ name, departmentId, employeeIds, signatoryIds }` |
| PUT | `/presets/:id` | |
| DELETE | `/presets/:id` | |

## Holidays

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/holidays` | Every signed-in user (Home shows them). Optional `year` filter: the ones dated in that year plus every yearly one. Ordered by date |
| POST | `/holidays` | `{ name, date, type, repeatsYearly?, active? }`. 422 for a missing name/date/type, an invalid date, or a name already on that date (for a yearly one: on that month and day) |
| PUT | `/holidays/:id` | Same body; `repeatsYearly` / `active` not sent = unchanged |
| DELETE | `/holidays/:id` | |

`Holiday`: `{ id, name, date: 'YYYY-MM-DD', type: 'regular' | 'specialNonWorking' | 'specialWorking', repeatsYearly, active }`.
`repeatsYearly` (default true) puts it on the same month and day every year (constants/holidays.js
`holidaysInYear` places it on a year's calendar); false keeps it to its own date. `active: false` hides
it from Home; the Holidays page still lists it, greyed out.

## Users, roles and access matrix

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/users` | **Never returns passwords** |
| POST | `/users` | `{ name, email, username, password, role, scope: { limited, departmentIds }, canUnlockPastSchedules, active }`. 422 for a duplicate `username`/`email` or a short `password`. `canUnlockPastSchedules` is only kept for non-Admins. `active: false` deactivates the account (not your own, nor the only active Admin) |
| PUT | `/users/:id` | Same body. A blank `password` keeps the current one |
| DELETE | `/users/:id` | 409 for the last Admin or the signed-in user |
| GET | `/roles` | `{ data: ['Admin', 'Human Resource', ...] }` |
| POST | `/roles` | `{ name }` |
| PUT | `/roles/:name` | `{ name }`. Renames the role on users and in the access matrix |
| DELETE | `/roles/:name` | 409 for `Admin` or while users hold it |
| GET | `/access-matrix` | `{ data: { [role]: { [pageKey]: { view, add, edit, delete } } } }` |
| PUT | `/access-matrix` | `{ matrix }`. Replaces the whole matrix |

## Attendance (fingerprint punches)

Fingerprint devices push punches to the backend (`/iclock`, see backend/README.md). When new ones
arrive the live-update stream sends `{ resources: ['attendance'] }`; the app then fetches the ones
after the last it saw and shows a snackbar for each `live` one (components/AttendanceSnackbar.jsx).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/attendance` | Employees **view** (own departments). `[{ id, employee: { id, idNo, name, idPicture } \| null, employeeId, pin, deviceSerial, date, time, punchedAt, receivedAt, type: 'in' \| 'out', source: 'schedule' \| 'device', shiftDate, shiftCode, rangeStart, rangeEnd, lateMinutes, undertimeMinutes, live }]`, newest first; `?after=<id>` gives the ones after a punch, oldest first. Also `from`, `to`, `employeeId`, `limit` |
| GET | `/attendance/unmatched` | `[{ pin, count, firstAt, lastAt, devices }]`: User IDs whose punches matched no employee (Configuration). Saving an employee attaches the ones with their ID number, so POST/PUT `/employees` also announce `attendance` |
| GET | `/attendance/tracking` | `{ since: 'YYYY-MM-DD' \| null }`: the first punch ever recorded. The Attendance tab doesn't count days before it as absences |
| GET | `/attendance/devices` | `{ devices: [{ id, serialNumber, allowed, lastSeenAt, lastAddress }], server: { addresses, port } }` |
| PUT | `/attendance/devices/:id` | `{ allowed }`: connect (live scans from now on; `connectedAt` set, confirmed when the device next checks in: `lastSeenAt` ≥ `connectedAt`) or disconnect |
| DELETE | `/attendance/devices/:id` | Forget a device; its punches stay |
| POST | `/attendance/devices/:id/fetch` | Download data: `{ from, to }` ('YYYY-MM-DD'): ask the connected device for its punches on those days (when it next checks in). 422 `device` when it isn't connected or in touch. Each device in the list carries `commands` (`{ cmdId, kind: 'fetch' \| 'check', from, to, status: 'queued' \| 'sent' \| 'done' \| 'failed', returnCode, received, added, lastDataAt, … }`); the Download data dialog follows `received` / `added` until the device has answered and nothing more arrives |

## Settings (organisation-wide singletons)

Each of these is **one record for the whole organisation**, stored in the database and the same for every
client. Branding (sidebar logo and label) and print settings are *not* per-user or per-browser
preferences, so the backend must never key them by user, and the frontend never caches them in
`localStorage`. A change made by one client shows for everyone on their next load.

| Method | Path | Notes |
| --- | --- | --- |
| GET / PUT | `/settings/policy` | `{ baseLeaveCredits, workingDayThresholdPerPeriod, licenseExpiryWarningDays, lateGraceMinutes, undertimeGraceMinutes, clockInWindowMinutes, clockOutWindowMinutes, attendanceSnackbarSeconds }`. `attendanceSnackbarSeconds` is how long a "… clocked in" snackbar stays on screen (2–120, default 8). `licenseExpiryWarningDays` is how many days before a PRC license expires it's flagged "Expires soon" (default 60). The four minute values are the attendance rules for every shift time range: late after start + `lateGraceMinutes` (15), undertime before end − `undertimeGraceMinutes` (15), and a clock-in / clock-out registers for a range from `clockInWindowMinutes` before its start (60) until `clockOutWindowMinutes` after its end (60) |
| GET / PUT | `/settings/branding` | `{ logoImage, appName }`. **GET is public**, because the login page shows it |
| GET / PUT | `/settings/print` | `{ headerImage, headerAlign, headerImageHeight, showTitle, showLegend, showSignatoryLabels, paper, approverName, approverTitle }` (see `DEFAULT_PRINT_SETTINGS`). `approverName`/`approverTitle` are the third, mandatory signature on every printed schedule and are both required (422) |

---

## Rules the backend enforces

The frontend's own checks only give quick feedback. These rules are enforced by the backend:

1. **Past months are locked.** For a month before the current one, changing a schedule's shifts or
   deleting it returns 403 unless the caller is an Admin or their account has
   `canUnlockPastSchedules` (the Users page's "Can unlock past schedules"). Creating a schedule
   there is Admin-only (403 for everyone else).
1. **Department scope.** A user whose `scope.limited` is true only reads and writes employees,
   schedules, shifts and presets inside `scope.departmentIds` (plus their sub-departments). They also
   see schedules that roster one of their employees. Scope comes from the session; a `departmentIds`
   query parameter can only narrow it.
2. **Access matrix.** Every write checks the caller role's `add/edit/delete` privilege for the
   matching page key (see `src/Layout/permissions.js`). Page-specific reads need that page's `view`:
   `GET /employees/:id` and `/files/:id` (employees); `GET /schedules/:id` and `/presets` (schedule);
   `/settings/print` (print or schedule); `/salary-classifications` (employees, positions or
   salaries); `/users` and `/roles` (users). Without employees view, `GET /employees` returns a
   directory subset of fields, and `GET /access-matrix` returns only the caller's own role row
   unless they have users view.
3. **Leave credits.** A schedule save that would push an employee past their leave balance is
   rejected with 422.
4. **Uniqueness:** employee `idNo`; shift `code`; schedule `name` (**per period** — unique among schedules with the same `year`, `month` and `period`, reusable in other periods); and the names of departments,
   positions, statuses, salary classifications, roles and users (`username`, `email`), all
   compared case-insensitively.
5. **Passwords** must be hashed and never returned.
