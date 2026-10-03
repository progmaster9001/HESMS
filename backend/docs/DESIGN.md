# Backend design

This is the assessment and plan written before implementation. It was derived from the frontend's data-access layer
(`frontend/src/api/`, `frontend/src/hooks/`) and the contract it already speaks
(`frontend/docs/API_CONTRACT.md`), which the backend implements **as-is**.

## 1. Entities the frontend uses

| Entity | Frontend module | Operations used |
| --- | --- | --- |
| Employee (with embedded status/position/license/leave history and attachments) | `api/employees.js` | paginated list + search/filter, get, create, update, delete |
| Department (one level of sub-departments) | `api/departments.js` | list, create, update, delete |
| Position | `api/positions.js` | list, create, update (rename cascades), delete |
| Salary classification | `api/salaryClassifications.js` | list, create, update, delete |
| Status | `api/statuses.js` | list, create, update (rename cascades), delete |
| Shift code | `api/shiftCodes.js` | list, create, update, delete |
| Schedule (department + half-month period + roster) | `api/schedules.js` | list (filters), get, create, save shifts, delete |
| Shift (employee × date → code) | `api/shifts.js` | list (filters) — written only through a schedule |
| Preset (saved roster) | `api/presets.js` | list, create, update, delete |
| User (app account) | `api/users.js` | list, create, update, delete |
| Role + access matrix | `api/accessControl.js` | roles CRUD, matrix read/replace |
| Settings: policy, branding, print (organisation-wide singletons) | `api/settings.js` | get, replace |
| Session | `api/auth.js` | login, logout, me |

## 2. Collections / models

| Collection | Key fields | Constraints / indexes |
| --- | --- | --- |
| `departments` | `name`, `parentId → departments` (null = main), `sortKey` | unique `name` (case-insensitive) |
| `positions` | `name`, `suffix`, `requiresLicense`, `canSign`, `departmentId → departments`, `salaryClassificationId → salaryclassifications` | unique `name` (ci) |
| `salaryclassifications` | `name`, `amount ≥ 0` | unique `name` (ci) |
| `statuses` | `name`, `color` (palette enum), `includedInScheduling`, `assignablePositionDepartment` | unique `name` (ci) |
| `shiftcodes` | `name`, `code`, colours, `group` enum, `period` enum, `value ≥ 0`, `ranges[]`, `departments[] → departments` | unique `code` (ci) |
| `employees` | identity, `departmentId → departments`, `position`/`status` (names, see §10), dates, license, `leaveCredits`, embedded histories, attachment metadata | unique `idNo` (ci); indexes on `departmentId`, `status`, `position` |
| `schedules` | `departmentId`, `year`, `month (0–11)`, `period (1/2)`, `name`, `employeeIds[]`, `signatoryIds[]` | unique (`year`,`month`,`period`,`name` ci) — names are unique **per period** |
| `shifts` | `employeeId → employees`, `date (YYYY-MM-DD)`, `code` | unique (`employeeId`,`date`); index `date` |
| `presets` | `name`, `departmentId`, `employeeIds[]`, `signatoryIds[]` | — |
| `users` | `name`, `email`, `username`, `passwordHash` (bcrypt), `role` (name), `scope {limited, departmentIds[]}` | unique `username` (ci); unique non-empty `email` (ci) |
| `roles` | `name`, `privileges {pageKey: {view, add, edit, delete}}` | unique `name` (ci); `Admin` built in |
| `settings` | `_id: 'policy' \| 'branding' \| 'print'`, `value` | one document per singleton |
| `attachments.files/chunks` | GridFS — employee ID pictures and documents | — |
| `sessions` | express-session store (connect-mongo) | TTL |

Calendar dates are stored as `YYYY-MM-DD` strings. They are dates, not instants, and storing them as strings
avoids time-zone shifts and still sorts and range-queries correctly.

## 3. Relationships and delete behaviour

| Relationship | Stored as | On delete of the referenced record |
| --- | --- | --- |
| Department → parent department | `parentId` ObjectId | **blocked** while it has sub-departments |
| Employee → department | `departmentId` ObjectId | **blocked** while it has employees |
| Position → department / salary class | ObjectIds | department delete **blocked** while positions belong to it; salary class delete **blocked** while used |
| Shift code → departments | ObjectId[] | department removed from the list (cascade cleanup) |
| Schedule → department, employees | ObjectId(s) | department delete **blocked** while schedules exist (historical record); employee delete **pulls** them from rosters and signatories |
| Preset → department, employees | ObjectId(s) | department delete **cascades** (presets are conveniences); employee delete pulls them |
| Shift → employee | `employeeId` | employee delete **cascades** (their shifts go) |
| Shift → shift code | `code` string | not touched: history keeps the code it was recorded with |
| Employee → position / status | **name** strings (legacy, §10) | delete **blocked** while held; rename **cascades** (`updateMany`) |
| User → role | name string | role delete **blocked** while held; rename cascades |
| User → departments (scope) | ObjectId[] | department removed from scopes |
| Employee → attachments | GridFS file ids | files deleted with the employee or when replaced |

MongoDB standalone servers have no multi-document transactions, so cascades run as ordered single-collection
operations, each atomic on its own. The referencing update runs first wherever a partial failure would otherwise
leave dangling references.

## 4. Endpoints

All endpoints are under `/api`, exactly as in `frontend/docs/API_CONTRACT.md`, plus:

* `GET /api/health`: liveness and database status.
* `POST /api/files` (multipart) and `GET /api/files/:id`: employee attachments (mismatch #1 below).

The spec's example endpoints with no frontend use (`GET /departments/:id`, `PUT /schedules/:id`) are **not**
created.

## 5. Request/response contracts

* Single → `{ data }`, list → `{ data: [] }`, paginated → `{ data, pagination }`, create → 201, delete → 204.
* Errors → `{ error: { code, message, fields? } }` with the generic codes the frontend switches on
  (`NOT_FOUND`, `VALIDATION_ERROR`, `CONFLICT`, `UNAUTHORIZED`, `FORBIDDEN`, `BAD_REQUEST`, `INTERNAL_ERROR`).
  `useEmployee`/`useScheduleById` detect 404s by `code === 'NOT_FOUND'`, so resource-specific codes such as
  `EMPLOYEE_NOT_FOUND` would break them. The *message* names the resource instead.
* Ids: Mongo `_id` is exposed as a string `id`. `_id` and `__v` never appear. References that are empty are
  serialised as `''` (e.g. `parentId: ''`), which is what the frontend checks for.

## 6. Pagination

`GET /api/employees?page&limit`: `page ≥ 1` (default 1), `1 ≤ limit` (default 20, values above 100 clamp to
100). A non-integer or out-of-range value returns 400 with `fields`. The query runs `countDocuments` and
`find().sort().skip().limit()` in parallel, at the database level.

`/schedules` and `/shifts` are filtered by period/date range rather than paginated: their consumers need
complete calendar ranges. This is documented as technical debt.

## 7. Search / filter / sort (employees)

* `search`: case-insensitive substring over name, ID number, position and address. It is regex-escaped.
* `department`: department id; a main department also matches its sub-departments.
* `status`: status name.
* `departmentIds`: comma-separated allow-list, always **intersected** with the signed-in user's department
  scope. A client can narrow its view, never widen it.
* `sortBy` ∈ `name, lastName, idNo, position, status, dateHired, dateOfBirth, createdAt`, and
  `sortOrder` ∈ `asc, desc`. Any other value returns 400. The default is creation order.

## 8. Folder structure

```text
backend/
├── src/
│   ├── config/        env.js (load + validate env), database.js
│   ├── models/        one Mongoose model per collection
│   ├── validators/    request-body validation → 422 field errors
│   ├── services/      business rules + database work
│   ├── controllers/   HTTP ↔ service translation
│   ├── routes/        URL + auth/permission middleware → controller
│   ├── middleware/    auth, error handler, request logger
│   ├── lib/           errors, logger, pagination, validation helpers, serialisation
│   ├── seed/          sample data + `npm run seed`
│   ├── app.js         Express app (no listening; used by tests)
│   └── server.js      connect DB, listen, graceful shutdown
├── scripts/devDatabase.js   portable local MongoDB (mongodb-memory-server, persisted to .mongo-data/)
└── test/                    node:test + supertest against an in-memory MongoDB
```

## 9. Environment variables

`PORT`, `MONGODB_URI`, `CLIENT_URL` (comma-separated allowed origins), `SESSION_SECRET`, `NODE_ENV`,
`COOKIE_SECURE`, `TRUST_PROXY`, `LOG_LEVEL`. See `.env.example`.

## 10. Frontend/backend contract mismatches found, and their resolution

1. **Attachments are browser `File` objects inside the employee JSON.** `JSON.stringify(File)` is `{}`, so
   they would be silently lost. Fix: `POST /api/files` (GridFS). Before saving an employee, the frontend data
   layer uploads any new `File` and replaces it with `{ fileId, name, size, type }`, and `useObjectUrl` previews
   stored files from `GET /api/files/:id`. No component changes.
2. **Mock mode.** `src/mocks/` and the mock branch of `api/client.js` are removed, along with
   `VITE_USE_MOCK_API` and `VITE_MOCK_LATENCY_MS`. The seed data moves to `backend/src/seed/`.
   `VITE_API_URL` points at the API.
3. **Seed ids** (`'nursing'`, `'emp-1'`) become ObjectIds. The frontend treats ids as opaque strings, so no
   change is needed.
4. **Employees reference position and status by name.** Kept, because changing it would touch most of the
   frontend. The server validates that the name exists, blocks deleting a referenced one and cascades renames.
   Moving to ids remains documented debt.
5. **Leave-credit overspend** was only checked in the browser. `PUT /schedules/:id/shifts` now rejects it (422).
6. **Department scope and the access matrix** were enforced only in the browser. The server now enforces every
   write against the role's privileges and the user's department scope.
