import * as api from '../api/shiftCodes';
import { useResource } from './resourceStore';
import { invalidate, shiftCodesStore } from './stores';

const EMPTY = [];

export function useShiftCodes() {
  return useResource(shiftCodesStore, EMPTY);
}

export async function createShiftCode(shiftCode) {
  const { id: _draftId, ...data } = shiftCode; // eslint-disable-line no-unused-vars -- the server assigns ids
  const created = await api.createShiftCode(data);
  await invalidate(shiftCodesStore);
  return created;
}

export async function updateShiftCode(id, shiftCode) {
  const updated = await api.updateShiftCode(id, shiftCode);
  await invalidate(shiftCodesStore);
  return updated;
}

export async function deleteShiftCode(id) {
  await api.deleteShiftCode(id);
  await invalidate(shiftCodesStore);
}
