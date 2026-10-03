import * as api from '../api/departments';
import { useResource } from './resourceStore';
import { departmentsStore, invalidate } from './stores';

const EMPTY = [];

/** [{ id, name, parentId }], each main department followed by its sub-departments. */
export function useDepartments() {
  return useResource(departmentsStore, EMPTY);
}

export async function createDepartment(input) {
  const created = await api.createDepartment(input);
  await invalidate(departmentsStore);
  return created;
}

export async function updateDepartment(id, input) {
  const updated = await api.updateDepartment(id, input);
  await invalidate(departmentsStore);
  return updated;
}

export async function deleteDepartment(id) {
  await api.deleteDepartment(id);
  await invalidate(departmentsStore);
}
