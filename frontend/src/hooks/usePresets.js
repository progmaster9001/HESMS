import * as api from '../api/presets';
import { useResource } from './resourceStore';
import { invalidate, presetsStore } from './stores';

const EMPTY_MAP = {};

/** Saved rosters, keyed by id: { [id]: { id, name, departmentId, subDepartmentIds, employeeIds, signatoryIds } }. */
export function usePresets() {
  return useResource(presetsStore, EMPTY_MAP);
}

/** Creates the preset when `id` is null, otherwise updates it. */
export async function savePreset(id, preset) {
  const saved = id ? await api.updatePreset(id, preset) : await api.createPreset(preset);
  await invalidate(presetsStore);
  return saved;
}

export async function deletePreset(id) {
  await api.deletePreset(id);
  await invalidate(presetsStore);
}
