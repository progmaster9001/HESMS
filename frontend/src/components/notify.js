import { useSyncExternalStore } from 'react';

/**
 * The app's one way to say an action finished (docs/DESIGN_SYSTEM.md): a short message in the corner
 * that goes by itself — for a save or delete whose result isn't otherwise visible (a dialog that
 * closed, a row that went away). Shown by <Notifications /> (App.jsx).
 *
 *   notify.success('User added');
 *   notify.error(`Unable to delete Ana: ${getErrorMessage(error)}`);
 *
 * A problem the user has to fix in a form stays in the form, next to its field; this is for the
 * outcome, not for validation.
 */
const SHOWN_FOR = { success: 4000, info: 5000, error: 8000 };
const MAX_SHOWN = 4;

let items = [];
let nextId = 1;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());

export function dismiss(id) {
  items = items.filter((item) => item.id !== id);
  emit();
}

function show(kind, message) {
  const id = nextId++;
  items = [...items, { id, kind, message }].slice(-MAX_SHOWN);
  emit();
  setTimeout(() => dismiss(id), SHOWN_FOR[kind]);
  return id;
}

export const notify = {
  success: (message) => show('success', message),
  info: (message) => show('info', message),
  error: (message) => show('error', message),
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The notifications showing now, oldest first. */
export const useNotifications = () => useSyncExternalStore(subscribe, () => items);
