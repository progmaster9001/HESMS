# HHESMS backend

Express (Node.js) REST API with MongoDB for the Hospital Employee Scheduling & Management System.
It is the persistent source of truth for the React frontend in `../frontend`, and implements the
contract that frontend was built against (`../frontend/docs/API_CONTRACT.md`). Design decisions,
models and relationships are in [`docs/DESIGN.md`](docs/DESIGN.md).

```text
React (Vite) ── HTTP/JSON + session cookie ──► Express (/api) ──► MongoDB
```

## Requirements

* Node.js 20.12 or newer (developed on 24)
* MongoDB 6 or newer. For local development, `npm run db:dev` runs a portable one with no install.

## Installation

```bash
npm install
cp .env.example .env    # then edit .env (see below)
```

`npm install` also downloads the official MongoDB server binary that `mongodb-memory-server` uses for
`npm run db:dev` and the tests (once, into `node_modules/.cache`).

## Environment variables

All configuration comes from the environment. A local `.env` file is read if present, and real
environment variables override it. The server refuses to start, and says why, if a required value is
missing or invalid.

| Variable | Required | Example | Purpose |
| --- | --- | --- | --- |
| `MONGODB_URI` | yes | `mongodb://127.0.0.1:27017/hhesms` | Connection string, including the database name |
| `CLIENT_URL` | yes | `http://localhost:5173` | Browser origin(s) allowed to call the API with cookies (CORS), comma-separated |
| `SESSION_SECRET` | yes | 48 random characters | Signs the session cookie; at least 32 characters. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `PORT` | no | `5000` | Port to listen on (default 5000) |
| `NODE_ENV` | no | `development` | `production` turns on secure cookies and blocks `seed --reset` |
| `COOKIE_SECURE` | no | `true` | HTTPS-only session cookie (default: on in production) |
| `TRUST_PROXY` | no | `1` | Number of reverse proxies in front of the API |
| `LOG_LEVEL` | no | `info` | `error` / `warn` / `info` / `debug` |

In development, the frontend calls `/api` on its own dev server, which forwards to this API
(`frontend/vite.config.js`). Browsers therefore never call the API cross-origin, and `CLIENT_URL` only
matters when the frontend is configured to call the API's URL directly.

## Development

Run these in three terminals:

```bash
npm run db:dev      # 1. portable MongoDB on 127.0.0.1:27017, data kept in .mongo-data/
npm run seed        # 2. once: load the sample data into the empty database
npm run dev         # 3. API on http://localhost:5000/api, restarts on file changes
```

Then, in `../frontend`, run `npm run dev` and open http://localhost:5173.

**From a phone or another device on the same Wi-Fi**, open `http://<this PC's IP>:5173`. Windows
Firewall must allow inbound connections to port 5173. Nothing else is needed, because the dev server
forwards `/api` to the API.

| Command | What it does |
| --- | --- |
| `npm start` | Start the API (production) |
| `npm run dev` | Start with automatic restart on file changes |
| `npm run db:dev` | Portable local MongoDB (development only) |
| `npm run seed` | Load sample data into an **empty** database |
| `npm run seed -- --reset` | Wipe the app's data and reload the sample (refused when `NODE_ENV=production`) |
| `npm run db:empty` | Delete **all** the app's data, leaving an empty database like a brand-new install (asks you to type the database's name first; `-- --yes` skips that; refused when `NODE_ENV=production`). Then `npm run create-admin` for the first account |
| `npm run seed -- --stress=50` | Sample data plus 50 extra employees per department, with today's shifts (layout testing) |
| `npm run simulate` | Fill a **separate** database (`hhesms_sim`) with a production-sized simulated hospital (see below) |
| `npm run dev:sim` | Like `npm run dev`, but serving that simulation database instead of your real one |
| `npm run create-admin -- --username=… --name="…"` | Production setup: create an Admin and the essential records, without sample data (see below) |
| `npm run create-admin -- --username=… --reset-password` | Set a new password for an account, e.g. a locked-out admin (also reactivates it) |
| `npm run set-password -- --username=…` | Give any account a new password (typed twice, hidden) and sign it out on every device. `--allow-weak` skips the password rules (any 1–200 characters; it says which rule was skipped). A deactivated account stays deactivated. `NEW_PASSWORD` in the environment instead of typing, for automation |
| `npm run add-punch -- E-0003 "2026-09-15 07:55" "2026-09-15 16:05"` | Test only: write punches straight into the **simulation** database (`--db=…` for another; never the real one), at any date — past ones included, which a connected device's live scans can't be. Stored and read like a device's; reload the employee's page |
| `npm run punch -- 2 35:out --every 5` | Pretend to be a fingerprint device: send punches for User IDs 2 and 35 to the API on this computer (see Attendance below and the comment in scripts/punch.js) |
| `npm test` | API test suite against a throwaway in-memory MongoDB |

### Database

Any MongoDB 6+ works: a local install, Docker (`mongo:8`) or MongoDB Atlas. Set `MONGODB_URI`
accordingly. Indexes are created and synchronised on startup. Sessions are stored in the `sessions`
collection, and employee attachments in GridFS (`attachments.files` / `attachments.chunks`).

If the database can't be reached, the server exits with a message naming the (credential-free) URI.
`GET /api/health` reports the connection state at any time.

### Setting up a production database

Never load the sample data into production. It contains 30 fake employees and demo accounts with the
published passwords below, and `npm run seed` refuses to run when `NODE_ENV=production`. Instead, with
`MONGODB_URI` pointing at the empty production database:

```bash
npm run create-admin -- --username=jdoe --name="Juan Dela Cruz" --email=jdoe@hospital.ph
```

This asks for the password twice, with the typing hidden. It creates that Admin account plus the
records the app can't work without (the `Active` and `Resigned` statuses), skipping any that already
exist. Then sign in and set up departments, positions, shift codes and users from the app.

* The password is never taken as a command-line argument, where it would end up in shell history.
  For automated setups, set `ADMIN_PASSWORD` in the environment instead.
* **Locked out?** `npm run create-admin -- --username=jdoe --reset-password` sets a new password for
  an existing account.

### Data migrations

On startup, after connecting, the API brings an existing database up to date with the code
(`src/migrations`). Each migration checks whether it's still needed, so restarting does nothing more.

* **Shift codes per employee** (October 2026): shift codes no longer belong to departments; each employee
  has their own list (`shiftCodeIds`). Existing employees get the codes their department (or its main
  department) had, once, and the department links are removed from the shift codes.
* **Time ranges per employee** (October 2026): employees choose which time ranges of their shift codes
  they work (`shiftRanges`). Anyone without that list gets every range of each of their codes, once.
* **Yearly holidays** (October 2026): holidays repeat every year and can be switched off. Existing
  ones become one yearly holiday per name and month-day (the same holiday entered again for later
  years is removed), except a name whose date differs between years, which stays one entry per year;
  all are active.

### Seeding (development only)

Seeding never happens automatically. `npm run seed` refuses to run in production, or if the database
already has any application data, so it can't overwrite real records. The sample sign-in accounts are:

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `admin123` | Admin (all privileges) |
| `hr` | `hr12345` | Human Resource (no privileges until ticked in Users › Access matrix) |
| `user` | `user1234` | User (likewise) |

**Change these passwords before any real use.**

### Simulated hospital (development only)

To see how the app behaves with production-sized data, `npm run simulate` builds a made-up hospital in
a **separate database** on the same MongoDB server: `hhesms_sim` by default. Your real database (the
one `MONGODB_URI` names) is never touched. The simulation database's name must contain "sim" and
differ from `MONGODB_URI`'s, the command is refused when `NODE_ENV=production`, and each run replaces
the simulation database's contents. Schedules run from `--months` back (6, counting this one) to the
end of this month, or `--ahead` months after it (default 0): May to October when run in October. It
includes fingerprint punches for every worked shift in that window, the rest of this month too (from
an allowed device, `SIM-DEVICE`), so the employee page's Attendance tab has data to chart for every
month.

```bash
npm run simulate                                  # 250 employees, 6 months up to the end of this one
npm run simulate -- --employees=400 --months=12   # bigger and longer (30–3000 employees, 1–24 months back)
npm run simulate -- --ahead=2                     # also 2 months after this one (0–12 months ahead)
npm run simulate -- --seed=7                      # a different hospital; the same seed gives the same one
npm run simulate -- --db=hhesms_sim2              # another simulation database
```

It generates 13 departments, including the Nursing units (ICU, ER, Ward), with about 42 positions
and these employees:

* Varied names, ages, tenures and positions.
* Their histories: trainees who were regularised, resignations, maternity leaves (current and
  completed), transfers between Nursing units, promotions to head, PRC licenses (valid, expiring
  soon or lapsed) with renewals, and leave-credit grants.
* A half-month schedule per department for every period of the last `--months` months, plus the
  next period already planned.
* Shifts for those schedules: rotating AM/PM/Night and 12-hour shifts, office hours, driver on-call
  patterns, Philippine holidays, and occasional sick leave, absences, day-off requests and
  trainings. Leave credits are never exceeded.
* A saved preset per department.

The data respects the API's own rules, so it can be edited from the app like real data.

To use it, stop `npm run dev` and run `npm run dev:sim` instead (`-- --db=name` for another
simulation database). The frontend needs no change. The sidebar reads **HHESMS SIMULATION**, so you
always know which database you're on. Switch back with `npm run dev`. These sign-in accounts exist
in the simulation only:

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `admin123` | Admin |
| `hr` | `hr12345` | Human Resource (employee records; schedules read-only) |
| `scheduler` | `nursing2026` | Scheduler, limited to Nursing and its units |
| `user` | `user1234` | User (no privileges) |

## Authentication and authorisation

* `POST /api/auth/login` starts a server-side session, stored in MongoDB. Its id is kept in an HttpOnly,
  `SameSite=Lax` cookie (`hhesms.sid`, 8 hours, extended by activity). Passwords are stored only as
  bcrypt hashes and are never returned.
* **Failed sign-ins are rate-limited.** Successful ones don't count. Over a limit, the API answers
  `429 TOO_MANY_REQUESTS` with a `Retry-After` header, and the login page shows the message.

  | Limit | Failed attempts | Window | Guards against |
  | --- | --- | --- | --- |
  | Address + account | 5 | 15 minutes | Guessing one account's password |
  | Account (any address) | 20 | 1 hour | The same, spread over many addresses |
  | Address (any account) | 30 | 15 minutes | Trying many accounts from one place |

  The per-account limit is looser so that a stranger can't easily lock a real user out. Counters are
  kept in memory per API process: see Known limitations.
* **Password policy** (new and changed passwords): at least 8 characters, at least one letter and one
  number, must not contain the username, and must not be a well-known common password. The user form
  checks these as you type; the API enforces them, including in `npm run create-admin`. Existing
  passwords keep working until they're changed. The development sample accounts predate the policy.
* Every route except health, login/logout/me and `GET /settings/branding` requires a session.
* **Writes** need the role's privilege on the matching Access-matrix page. Admin always passes.
* **Reads** of data that belongs to one page need that page's **view** privilege:
  * one employee's full record and their attachments need `employees` view;
  * a single schedule and presets need `schedule` view;
  * print settings need `print` or `schedule` view;
  * salary classifications need `employees`, `positions` or `salaries` view;
  * users and roles need `users` view.
* Data the **always-open dashboard** and several pages share stays readable to every signed-in user:
  departments, positions, statuses, shift codes, schedules, shifts, policy and the employee list. Two
  limits apply:
  * Without `employees` view, the employee list returns only a **directory view**: names, department,
    position, status and the dates behind age, tenure, birthday and license alerts, plus the ID
    picture's metadata for avatars (`GET /employees/:id/photo`). Address, license number, documents
    and detailed histories are left out.
  * The access matrix returns only the caller's **own role's row**, unless they have `users` view.
* **Department-limited users** only see and change their departments' records:
  * the employee list and single employees;
  * schedules (theirs, plus any that roster one of their employees), shifts of their employees, and
    their presets.

  Writes outside their departments return 403. The department list itself stays complete, because the
  app needs every department's name. The caller's identity and scope come only from the session,
  never from the request.
* **Deactivated users** (`active: false`, the "Active" switch on the Users page) can't sign in. Once
  their password is right they get 403 "User deactivated. Please contact the system administrator.",
  and any session they still have ends on its next request. You can't deactivate your own account
  or the only active Admin. `npm run create-admin -- --username=… --reset-password` also reactivates.
* **Past months are locked.** For a month before the current one, saving a schedule's shifts or
  deleting it returns 403 unless the user is an Admin or has `canUnlockPastSchedules` ("Can unlock
  past schedules" on the Users page), and creating a schedule there returns 403 for anyone but an
  Admin. The flag is read from the account on every request, so changing it applies at once.

| Page key (Access matrix) | Guards |
| --- | --- |
| `employees` | employees add/edit/delete; file uploads (add or edit) |
| `departments`, `positions`, `salaries`, `status`, `shiftCodes` | that list's add/edit/delete |
| `schedule` | create (add), save shifts (edit), delete (delete); presets (edit) |
| `holidays` | holidays (add/edit/delete; everyone signed in can read them) |
| `users` | users and roles (view/add/edit/delete); access matrix (edit) |
| `employeesConfig` | `PUT /settings/policy` |
| `settings` | `PUT /settings/branding` |
| `print` | `PUT /settings/print` |

## API reference

Base URL: `http://localhost:<PORT>/api`. JSON in, JSON out.

**Conventions**

* Single record: `{ "data": {…} }`. List: `{ "data": […] }`. Paginated list:
  `{ "data": […], "pagination": {…} }`.
* Create → `201` with the record. Update → `200` with the record. Delete → `204` with no body.
* Records have a string `id`. `_id`, `__v` and timestamps are never exposed. An empty reference is `""`.
* Calendar dates are `YYYY-MM-DD` strings. Schedule `month` is 0-based, and `period` is `1` (days 1–15)
  or `2` (16 to month end).
* Request bodies are whitelisted: unknown fields (including `id`/`_id`) are ignored.

**Errors** always look like this:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Unable to save employee.", "fields": { "idNo": "ID number already in use" } } }
```

| Status | `code` | When |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | Malformed JSON, or invalid query parameters (with `fields`) |
| 401 | `UNAUTHORIZED` | Not signed in or wrong credentials. Also returned for unknown routes before sign-in |
| 403 | `FORBIDDEN` | The role lacks the privilege, or the record is outside the user's departments |
| 404 | `NOT_FOUND` | Unknown id, or a malformed id; unknown route when signed in |
| 409 | `CONFLICT` | Delete blocked by references, or a protected record |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 10 MB, or a file over 10 MB |
| 422 | `VALIDATION_ERROR` | Field validation failed; always has `fields` |
| 429 | `TOO_MANY_REQUESTS` | Too many failed sign-in attempts (see Authentication); has a `Retry-After` header |
| 500 | `INTERNAL_ERROR` | Anything unexpected. Details are logged, never returned |

Codes are deliberately generic: the frontend switches on them (e.g. `NOT_FOUND`), and the message names
the resource.

### Health

| | |
| --- | --- |
| `GET /health` | Liveness and database state. `200 { "status": "ok", "database": "connected" }`, or `503 { "status": "degraded", "database": "disconnected" }`. Public. |

### Live updates

| | |
| --- | --- |
| `GET /events` | A Server-Sent Events stream (`text/event-stream`) for the signed-in session. After any successful write, every connected client receives `event: change` / `data: { "resources": ["schedules", "shifts"], "by": "<client id>" }` and refetches those resources through the normal endpoints. Only names are sent, never record data. `by` echoes the writer's `X-Client-Id` request header, so the writing tab can skip its own change. A comment heartbeat every 25 s keeps idle connections open. Signing out closes the session's streams. 401 without a session |

Resource names: `employees`, `departments`, `positions`, `salaryClassifications`, `statuses`,
`shiftCodes`, `schedules`, `shifts`, `presets`, `users`, `roles`, `accessMatrix`, `policy`,
`branding`, `print`. Each write route lists what it changes, cascades included, in
`src/routes/index.js` (`announces(...)`).

**Deployment notes**
* A reverse proxy in front of the API must not buffer `/api/events` (nginx: `proxy_buffering off;`).
  The API also sends `X-Accel-Buffering: no` for this.
* Connected clients are tracked in memory. Running several API processes would need a shared
  channel instead, e.g. MongoDB change streams (replica set) or Redis pub/sub.

### Auth

| Method & URL | Body | Response | Errors |
| --- | --- | --- | --- |
| `POST /auth/login` | `{ username, password }` (username case-insensitive) | `200 { data: User }`; sets the session cookie | 401 (one generic message); 429 after too many failures |
| `POST /auth/logout` | — | `204` | — |
| `GET /auth/me` | — | `200 { data: User }` | 401 when signed out |

### Employees

| Method & URL | Purpose |
| --- | --- |
| `GET /employees` | Paginated, searched, filtered, sorted list |
| `GET /employees/:id` | One employee |
| `GET /employees/:id/photo` | The employee's ID picture (image only), for avatars. Unlike other attachments, it is visible to anyone signed in who can see the employee's name (department scope still applies). 404 when there's none. Link with `?v=<fileId>` so a replaced picture isn't served from cache |
| `POST /employees` | Create |
| `PUT /employees/:id` | Replace the editable fields |
| `DELETE /employees/:id` | Delete, also deleting their shifts, fingerprint punches and attachments and removing them from schedule/preset rosters. Punches still on a device can be sent again (`POST /attendance/devices/:id/fetch`); they come back unmatched |

`GET /employees` query parameters (all optional; anything invalid returns 400):

| Param | Meaning |
| --- | --- |
| `page` | Integer ≥ 1 (default 1) |
| `limit` | Integer ≥ 1 (default 20; values above 100 are clamped to 100) |
| `search` | Case-insensitive substring of name, ID number, position or address |
| `department` | Department id; a main department includes its sub-departments |
| `status` | Status name |
| `departmentIds` | Comma-separated department ids to narrow to (intersected with the user's scope) |
| `sortBy` | `name`, `lastName`, `idNo`, `position`, `status`, `dateHired`, `dateOfBirth`, `createdAt` (default) |
| `sortOrder` | `asc` (default) or `desc` |

Response: `{ data: Employee[], pagination: { page, limit, total, totalPages, hasNextPage, hasPreviousPage } }`.
Pagination, filtering and sorting all run in MongoDB.

**Employee body** (create/update):

| Field | Rules |
| --- | --- |
| `firstName`, `lastName` | Required, ≤ 80 characters |
| `middleName` | ≤ 80 |
| `idNo` | Required, ≤ 40, unique (case-insensitive) |
| `departmentId` | Existing department; required unless the status is not "assignable" (e.g. Trainee) |
| `position` | Name of an existing position, or `""`. If the position requires a license, `licenseNumber` and `licenseValidUntil` are required |
| `status` | Name of an existing status, or `""`. If set, `statusDate` is required and not in the future |
| `sex` | `""`, `Male` or `Female` |
| `dateOfBirth`, `dateHired`, `statusDate`, `licenseValidUntil` | `YYYY-MM-DD`. Birth date not in the future; hire date not before birth; status date not before hire |
| `address` | ≤ 300 |
| `email` | Optional; a valid email address, stored lowercase |
| `mobileNumber` | Optional; a Philippine mobile number in any common form, stored as `09XXXXXXXXX` |
| `leaveCredits` | Number |
| `statusHistory`, `positionHistory`, `licenseHistory`, `leaveCreditHistory` | Arrays of the history entries the form builds |
| `idPicture`, `complianceDocs.<key>`, `otherAttachments[].file` | `null`, or a stored file `{ fileId, name, size, type }` from `POST /files` |

`name` is always rebuilt from the name parts. Replaced or removed attachments are deleted from storage.

### Files (employee attachments)

| Method & URL | Purpose | Notes |
| --- | --- | --- |
| `POST /files` | Upload one file (`multipart/form-data`, field `file`) | Images or PDF, ≤ 10 MB. `201 { data: { fileId, name, size, type } }`. 422 for other types; needs `employees` add or edit |
| `GET /files/:id` | View or download a stored file | Served sandboxed (no scripts). 404 if unknown |

### Departments, positions, salary classifications, statuses, shift codes

Each has `GET` (list), `POST` (create), `PUT /:id` (update) and `DELETE /:id`. The paths are
`/departments`, `/positions`, `/salary-classifications`, `/statuses` and `/shift-codes`.

| Resource | Body | Notable rules |
| --- | --- | --- |
| Department | `{ name, parentId }` | Unique name. Parent must be a main department. A department with sub-departments can't become one. Listed with each main department followed by its subs. **Delete → 409** while it has employees, sub-departments, positions or schedules. On delete it is removed from user scopes, and its presets are deleted |
| Position | `{ name, suffix, requiresLicense, canSign, departmentId, salaryClassificationId }` | Unique name. **Rename cascades** to employees. Delete → 409 while held |
| Salary classification | `{ name, amount ≥ 0, dailyRate ≥ 0 }` | Unique name. `amount` is monthly; `dailyRate` is a fixed daily rate entered as is (optional, 0 = not set). Delete → 409 while positions use it |
| Status | `{ name, color, includedInScheduling, assignablePositionDepartment }` | Unique name; `color` from the palette. **Rename cascades** to employees. Delete → 409 for `Active`/`Resigned`, or while held |
| Shift code | `{ name, code, background, color, group, period, isHoliday, consumesLeaveCredit, value, ranges[{id,start,end}] }` | `code` is unique (case-insensitive) and stored uppercase; times are `HH:mm`. Which employees can be given it is each employee's `shiftCodeIds`, and which of its ranges they work their `shiftRanges` (removing a range takes it off everyone; anyone left with none gets all of them). On delete it's taken off every employee; recorded shifts keep their code |

### Schedules, shifts, presets

| Method & URL | Purpose / body | Rules and errors |
| --- | --- | --- |
| `GET /schedules?year&month&period&departmentId` | List (filters optional) | 400 for invalid filters |
| `GET /schedules/:id` | One schedule | 404 |
| `POST /schedules` | `{ departmentId, year, month, period, name, employeeIds, signatoryIds, resetShiftsFor }` | 422 if: `name` is taken **in the same period** (other periods may reuse it); the roster is empty or has employees who aren't the department's schedulable staff; someone is already on another schedule this period; more signatories than Print Settings leaves per schedule (4 minus its standing signatories), a standing signatory among them, or a signatory outside the department or not in a signing position. `resetShiftsFor` clears those candidates' leftover shifts in the period, but never another schedule's roster |
| `PUT /schedules/:id` | `{ signatoryIds, notes, employeeIds?, showPositions? }`; the details that can change after creation | Same signatory rules as creating; `notes` ≤ 1000 characters. `employeeIds` (optional) replaces the roster with creation's rules (at least one; the department's schedulable staff, anyone already on it may stay; nobody on another schedule this period): the removed lose their shifts in the period, the added start with none. `showPositions` (optional): `true`/`false` for this schedule's printout, `null` to follow Print Settings. 403 for a locked past month (as for shifts) |
| `PUT /schedules/:id/shifts` | `{ shifts: [{ employeeId, date, code }] }`; replaces the roster's shifts within the period | 422 if a shift is outside the period or roster, has an unknown code or duplicates an employee/day. Leave-consuming shifts past someone's leave credits are saved (their balance goes negative) |
| `DELETE /schedules/:id` | Delete; also clears the roster's shifts in that period | 404 |
| `GET /shifts?from&to&employeeId` | `{ data: [{ employeeId, date, code }] }` | 400 for invalid filters |
| `GET /presets`, `POST /presets`, `PUT /presets/:id`, `DELETE /presets/:id` | `{ name, departmentId, employeeIds, signatoryIds }` | Name required; at least one employee, all from the department |

### Holidays

| Endpoint | Body / query | Rules |
| --- | --- | --- |
| `GET /holidays` | Optional `?year=2026` | Everyone signed in (Home's holiday calendar); ordered by date. With `year`: the ones dated in it plus every yearly one |
| `POST /holidays` | `{ name, date, type, repeatsYearly?, active? }` | `type` ∈ `regular` / `specialNonWorking` / `specialWorking`; `date` `YYYY-MM-DD`. `repeatsYearly` (default true): it falls on that month and day every year, the date's year only says when it was entered; false for one year only (dates that move, like Holy Week). `active` (default true): false hides it from Home without deleting it. The same name can't be on one date twice (for a yearly one, on one month and day) |
| `PUT /holidays/:id` | Same body | `repeatsYearly` / `active` not sent = unchanged |
| `DELETE /holidays/:id` | | |

### Users, roles, access matrix

| Method & URL | Purpose / body | Rules and errors |
| --- | --- | --- |
| `GET /users` | List (never includes passwords) | Needs `users` view |
| `POST /users` | `{ name, email, username, password, role, scope: { limited, departmentIds }, canUnlockPastSchedules, canFixAttendance, active, skipPasswordRules }` | Unique username/email; username uses letters, digits, `.`, `-`, `_`; password policy (8+ characters, letter and number, not the username, not common) — unless `skipPasswordRules` (then any 1–200 characters; refused for an Admin); existing role; a limited user needs ≥ 1 department |
| `PUT /users/:id` | Same body; a blank `password` keeps the current one | 422 if it would demote the only Admin |
| `DELETE /users/:id` | Delete | 409 for yourself or the only Admin |
| `GET /roles` | `["Admin", …]` | — |
| `POST /roles` | `{ name }` | 422 for a duplicate |
| `PUT /roles/:name` | `{ name }`; renames, cascading to users | 409 for Admin |
| `DELETE /roles/:name` | Delete | 409 for Admin or while users hold it |
| `GET /access-matrix` | `{ data: { [role]: { [pageKey]: { view, add, edit, delete } } } }` | Every signed-in user (pages need their own privileges) |
| `PUT /access-matrix` | `{ matrix }`; replaces it | Unknown pages/actions are dropped; add/edit/delete imply view; Admin's row is ignored |

### Attendance (fingerprint devices)

ZKTeco devices (and compatible ones) send each punch to the API with their **ADMS / push** protocol.
On the device: *Comm. › Cloud Server Setting* — server address = this computer's IP, port = `PORT`
(5000), HTTPS off. These endpoints live at **`/iclock`**, outside `/api`, and never use a session:

| Method & URL | What the device does | Reply |
| --- | --- | --- |
| `GET /iclock/cdata?SN=…` | Handshake | Its options: upload attendance logs only (`TransFlag=TransData AttLog`), in real time, from its last bookmark (`ATTLOGStamp`) |
| `POST /iclock/cdata?SN=…&table=ATTLOG&Stamp=…` | Punches, one per line: `UserID<TAB>YYYY-MM-DD HH:mm:ss<TAB>status<TAB>verify…` | `OK` — taken in: punches made since it was connected (less 10 minutes) and ones in a Download data range being collected; the rest (its backlog from before connecting) acknowledged but not stored. **403** while it isn't connected |
| `GET /iclock/getrequest?SN=…` | Polls for commands (every few seconds) | The queued commands, one per line: `C:<id>:DATA QUERY ATTLOG StartTime=YYYY-MM-DD HH:mm:ss<TAB>EndTime=…` (send your punches for that range again) and `C:<id>:CHECK` (re-read options and upload; with the bookmark cleared, older firmware sends everything it has). Otherwise `OK`. Nothing on the device is ever changed or deleted |
| `POST /iclock/devicecmd?SN=…` | Reports results: `ID=1&Return=0&CMD=DATA`, one per line | Recorded on the command (Return below 0 = failed); `OK` |

A device is listed on its first contact (`AttendanceDevice`) but its punches are refused until it's
connected on Settings › Biometric devices (`allowed`, `connectedAt`): the endpoints can't
authenticate, so this is what stops anything else on the network from posting punches. Connecting
is for **live scans**: confirmed by the device's next check-in (`lastSeenAt` ≥ `connectedAt`), and
from then on each scan is received as it's made. Earlier punches come only from **Download data**.
Unhandled `/iclock` requests are acknowledged and logged (method, path, start of the body), so a
device that answers on another endpoint shows in the server's output. Other tables (operation logs, user
info) are acknowledged and dropped; **no fingerprints, face templates or photos are stored**, only times.
Fingerprint and face scans arrive the same way (ATTLOG); the verify field says which (`verifyMode`:
1 fingerprint, 15 face, 4 card…) and is shown with each punch.

**Importing from the attendance software's database** (`POST /api/attendance/import`, multipart: `file`,
`from`, `to`, optional `password`; Settings edit privilege): for when a device's logs were cleared.
ZKTeco's desktop software (ZKTime 5.0, ZKAccess…) keeps every punch it downloaded in `att2000.mdb` /
`att.accdb`: `CHECKINOUT` (USERID, CHECKTIME, CHECKTYPE, VERIFYCODE, sn) joined to `USERINFO`
(USERID → Badgenumber, the device User ID). It is read with `mdb-reader` (pure JavaScript, no Access
driver needed), never changed or kept. The punches in the date range are stored like a device's,
under their device's serial (`ACCESS-DB` when the row has none), skipping any already here from
any device, and never announced. Up to 512 MB.

Each punch (`AttendanceLog`) is stored once (device + User ID + time is unique; devices resend) and read when it arrives:

* **Employee**: the User ID is the ID number: the same text (`E-002`) or the same number (`2`, `002`), when only one employee has that number. Unmatched punches are kept with no employee, listed on Settings › Biometric devices, and attached when an employee is added (or edited) with that ID number — read against their schedule then; punches dated before their date hired stay unmatched. A punch that already belongs to someone never moves.
* **In or out** (as stored, for the snackbar): from the employee's scheduled shifts (the day before, that day and the next) and their time ranges. A punch from `clockInWindowMinutes` before a range's start up to its midpoint is a clock-in, after the midpoint up to `clockOutWindowMinutes` past its end a clock-out; the nearest start/end wins. Late = in more than `lateGraceMinutes` after the start (counted from the start), undertime = out more than `undertimeGraceMinutes` before the end. Nothing fits (no shift, outside the windows): the device's In/Out key.
* **Live**: punched within 15 minutes of arriving. Open apps announce only live punches, not a backlog uploaded later. The device's time is read as this computer's local time, so keep its clock right.

The employee's **Attendance tab doesn't rely on that stored reading**: it works each day out from the punches' times against the schedule as it is now (frontend `attendanceUtils.js`), so punches that arrive late (Download data) or a schedule changed afterwards still count for their shift.

New punches send `attendance` on the live-update stream (no punch data); open apps then fetch them:

| Method & URL | Who | Notes |
| --- | --- | --- |
| `GET /attendance` | Employees **view**, own departments only | Newest first. `?after=<punch id>`: the ones received after it, oldest first. `?from`/`?to` (YYYY-MM-DD), `?employeeId`, `?limit` (≤ 1000, default 50) |
| `GET /attendance/unmatched` | Configuration view | `[{ pin, count, firstAt, lastAt, devices }]`: User IDs whose punches matched no employee, most recent first |
| `GET /attendance/tracking` | Employees **view** | `{ since }`: the date of the first punch ever received (null before any). Days before it aren't absences: there was no device yet |
| `GET /attendance/devices` | Configuration view | `{ devices: [{ id, serialNumber, allowed, connectedAt, lastSeenAt, lastAddress, commands }], server: { addresses, port } }` |
| `PUT /attendance/devices/:id` | Configuration edit | `{ allowed: true \| false }`: connect (sets `connectedAt`; live scans from then on) or disconnect |
| `DELETE /attendance/devices/:id` | Configuration edit | Forgets the device (its punches stay); it reappears, not allowed, if it calls again |
| `POST /attendance/devices/:id/fetch` | Configuration edit | `{ from, to }` (YYYY-MM-DD): **Download data**: queues a date-range query plus CHECK and clears the bookmark; the device gets them when it next polls, and its uploads in that range are taken in for 15 minutes after. 422 if `to` is before `from`, or (field `device`) it isn't connected and checked in within 2 minutes. The device's `commands` (latest 20: `{ cmdId, kind: fetch \| check (\| catchUp on old records), from, to, status: queued \| sent \| done \| failed, returnCode, received, added, queuedAt, sentAt, doneAt, lastDataAt }`) come with `GET /attendance/devices`; Configuration's dialog shows `received` / `added` as they arrive |

### Settings (organisation-wide, the same for every client)

| Method & URL | Body | Rules |
| --- | --- | --- |
| `GET`/`PUT /settings/policy` | `{ baseLeaveCredits, workingDayThresholdPerPeriod, licenseExpiryWarningDays, lateGraceMinutes, undertimeGraceMinutes, clockInWindowMinutes, clockOutWindowMinutes, attendanceSnackbarSeconds }` | 0–365; 0.5–31; whole days 1–730 (default 60), the PRC "Expires soon" window; attendance rules in whole minutes: late / undertime grace 0–240 (default 15), clock-in / clock-out windows 0–720 (default 60); how long the attendance snackbar stays, whole seconds 2–120 (default 8) |
| `GET`/`PUT /settings/branding` | `{ logoImage, appName }` | **GET is public** (the login page shows it). `logoImage` is `""` or an image data URL |
| `GET`/`PUT /settings/print` | `{ headerImage, headerAlign, headerImageHeight, showTitle, showLegend, showSignatoryLabels, showPositions, paper, signatoryLabels, standingSignatories, approverName, approverTitle }` | `headerAlign` ∈ left/center/right; `paper` ∈ a4/letter/folio/f4/legal. Up to 5 signature lines: the ones picked per schedule (`signatoryLabels`: 4 labels, up to 40 characters each), then `standingSignatories` (2 × `{ enabled, employeeId, label }`: on every schedule while enabled; the employee is required then, and must be in a position that can sign), then the approver: `approverName` and `approverTitle` are required, up to 120 characters, labelled "Approved by:". Each schedule picks 4 minus the standing ones enabled |

## Testing

```bash
npm test
```

66 tests (`node:test` + supertest), each file against its own throwaway in-memory MongoDB, cover:

* employees: CRUD, search, filters, pagination, sorting, validation, duplicates, invalid ids and
  operator injection;
* attachments;
* department scope;
* reference lists: their cascades and delete conflicts;
* schedules: per-period names, double-booking, rosters, leave credits;
* presets;
* auth, sign-in rate limits, the password policy, the access matrix, users, roles and settings;
* read restrictions: per-page "view" privileges, the employee directory view, and department scope
  on reads;
* production setup: `create-admin` essentials, password reset, and refusing sample data in production;
* live updates: sign-in required, successful writes announced with the writer's client id, failed writes silent, every client notified, and streams closed on sign-out;
* app behaviour: health, malformed and oversized bodies, CORS, database failures that must not leak
  details, and no Mongo internals in responses.

## Project layout

```text
src/
  app.js            Express app (middleware, routes, error handling) — no listening
  server.js         config check → DB connect → listen → graceful shutdown
  config/           env.js (env loading/validation), database.js
  routes/           index.js: every API route with its auth/permission guards; deviceRoutes.js: /iclock for attendance devices
  controllers/      HTTP ↔ service translation
  services/         business rules and database work
  validators/       employee body validation (the others validate inside their service)
  models/           Mongoose schemas and indexes
  middleware/       auth, request logging, central error handler
  lib/              errors, logger, pagination, validation helpers, JSON serialisation, domain enums
  seed/             sample data and seedDatabase(); the simulated hospital (simulationData.js, simulate.js)
scripts/            seed.js (npm run seed), simulate.js (npm run simulate), devSim.js (npm run dev:sim),
                    devDatabase.js (npm run db:dev), createAdmin.js (npm run create-admin), punch.js (npm run punch)
test/               API tests
```

## Logging

The server logs one line per request (method, path, status, duration), plus startup, database
connection changes and unexpected errors with their stack. It never logs query strings, request bodies,
passwords, session ids or credentials, and connection strings are logged with credentials removed.

## Known limitations / next steps

* **`/shifts` and `/schedules` aren't paginated.** The frontend derives leave balances and dashboard
  stats from complete data. The date-range and period filters are the scaling path, together with
  server-side dashboard and leave-balance endpoints.
* **Employees reference positions and statuses by name** (the existing frontend contract). Integrity
  is kept by validation, blocked deletes and cascading renames. Moving to ids would remove the cascades.
* **No multi-document transactions.** These need a replica set. Cascades are ordered so a partial failure
  never leaves dangling references, but they aren't atomic.
* **Orphaned uploads.** Files uploaded for a form that was then cancelled stay in GridFS. A periodic
  cleanup of unreferenced files would remove them.
* **Sign-in rate-limit counters are in memory.** They reset when the API restarts, and each process
  counts separately. Running several API processes behind a load balancer needs a shared store (e.g.
  `rate-limit-mongo` or Redis) and `TRUST_PROXY`, so that client addresses are real rather than the
  proxy's.
* **The employee directory view is all-or-nothing per role.** Roles without Employees "view" still
  see every in-scope employee's name, birth date and similar fields on the dashboard. Hiding the
  dashboard's people lists for such roles would be a product decision.
