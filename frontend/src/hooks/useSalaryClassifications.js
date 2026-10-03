import * as api from '../api/salaryClassifications';
import { useResource } from './resourceStore';
import { invalidate, salaryClassificationsStore } from './stores';

const EMPTY = [];

export function useSalaryClassifications() {
  return useResource(salaryClassificationsStore, EMPTY);
}

export async function createSalaryClassification(input) {
  const created = await api.createSalaryClassification(input);
  await invalidate(salaryClassificationsStore);
  return created;
}

export async function updateSalaryClassification(id, input) {
  const updated = await api.updateSalaryClassification(id, input);
  await invalidate(salaryClassificationsStore);
  return updated;
}

export async function deleteSalaryClassification(id) {
  await api.deleteSalaryClassification(id);
  await invalidate(salaryClassificationsStore);
}
