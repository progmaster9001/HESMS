import * as api from '../api/employees';
import { ApiError } from '../api/errors';
import { uploadFile } from '../api/files';
import { DEFAULT_PAGE_SIZE, EMPTY_PAGE } from '../api/pagination';
import { useResource, useRevision } from './resourceStore';
import { employeeDirectoryStore, invalidate, presetsStore, recentPunchesStore, schedulesStore, shiftsStore, unmatchedPunchesStore } from './stores';
import useQuery from './useQuery';

const EMPTY = [];

/**
 * One page of employees, paginated, searched and filtered by the API — the Employees list never
 * downloads the whole table:
 *
 *   const { data, pagination, summary, isLoading, error } = useEmployees({ page, limit, search, department, status });
 *
 * `employment` / `license` are the list's quick filters; `summary: true` also asks for their counts
 * (GET /employees ?summary=1 — null until then).
 *
 * Refetches by itself after any employee mutation.
 */
export function useEmployees({ page = 1, limit = DEFAULT_PAGE_SIZE, search = '', department, status, departmentIds, sortBy, sortOrder, employment, license, summary = false } = {}) {
  const revision = useRevision(employeeDirectoryStore);
  const query = useQuery(
    api.getEmployees,
    {
      page,
      limit,
      search: search.trim() || undefined,
      department: department && department !== 'all' ? department : undefined,
      status: status && status !== 'all' ? status : undefined,
      departmentIds,
      sortBy: sortBy || undefined,
      sortOrder: sortBy ? sortOrder : undefined,
      employment: employment || undefined,
      license: license || undefined,
      summary: summary ? 1 : undefined,
    },
    { revision }
  );
  const result = query.data ?? EMPTY_PAGE;
  return { ...query, data: result.data, pagination: result.pagination, summary: result.summary ?? null };
}

/** One employee by id; `data` is null once a missing id has been confirmed (404). */
export function useEmployee(id) {
  const revision = useRevision(employeeDirectoryStore);
  const query = useQuery(api.getEmployee, id, { revision, enabled: Boolean(id) });
  const notFound = query.error?.code === 'NOT_FOUND';
  const data = notFound ? null : query.data?.id === id ? query.data : undefined;
  return {
    ...query,
    data,
    hasData: data !== undefined,
    error: notFound ? null : query.error,
    status: notFound ? 'success' : query.status,
  };
}

/** Every employee — only for features that need the whole roster (see stores.js). */
export function useEmployeeDirectory() {
  return useResource(employeeDirectoryStore, EMPTY);
}

/* ---------- mutations ---------- */

/**
 * Uploads every attachment that's still a browser File (new or replaced this edit) and puts the
 * stored file's { fileId, name, size, type } in its place — a File can't travel inside JSON.
 * Already-stored attachments pass through untouched. An upload failure is reported as a general
 * form error naming the file.
 */
async function uploadPendingFiles(employee) {
  const store = async (value) => {
    if (!(value instanceof Blob)) return value ?? null;
    try {
      return await uploadFile(value);
    } catch (error) {
      throw new ApiError({ status: error.status, code: error.code, message: `Couldn't upload "${value.name}": ${error.message}` });
    }
  };
  const complianceDocs = await Promise.all(
    Object.entries(employee.complianceDocs ?? {}).map(async ([key, value]) => [key, await store(value)])
  );
  return {
    ...employee,
    idPicture: await store(employee.idPicture),
    complianceDocs: Object.fromEntries(complianceDocs),
    otherAttachments: await Promise.all((employee.otherAttachments ?? []).map(async (a) => ({ ...a, file: await store(a.file) }))),
  };
}

/** Read the roster again after employees were added outside the form (the Excel import). */
export const refreshEmployees = () => invalidate(employeeDirectoryStore, unmatchedPunchesStore, recentPunchesStore);

export async function createEmployee(employee) {
  const { id: _clientId, ...data } = employee; // eslint-disable-line no-unused-vars -- the server assigns ids
  const created = await api.createEmployee(await uploadPendingFiles(data));
  // Saving can attach biometric punches that were waiting for their User ID.
  await invalidate(employeeDirectoryStore, unmatchedPunchesStore, recentPunchesStore);
  return created;
}

export async function updateEmployee(id, employee) {
  const updated = await api.updateEmployee(id, await uploadPendingFiles(employee));
  await invalidate(employeeDirectoryStore, unmatchedPunchesStore, recentPunchesStore);
  return updated;
}

/** Also removes them from shifts, schedules and presets (server-side), so those refetch too. */
export async function deleteEmployee(id) {
  await api.deleteEmployee(id);
  await invalidate(employeeDirectoryStore, shiftsStore, schedulesStore, presetsStore);
}
