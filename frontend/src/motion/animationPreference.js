import { useSyncExternalStore } from 'react';
import { MotionGlobalConfig } from 'framer-motion';

/**
 * "Disable animations" (Settings › General): a per-browser preference, kept in localStorage — not
 * an app-wide setting. While it's on, <html data-no-motion> switches off every CSS transition and
 * animation (motion.css; loading spinners keep turning), framer-motion skips its animations, and
 * App.jsx gives Mantine's modals, drawers and menus no transition.
 *
 *   const disabled = useAnimationsDisabled();
 *   setAnimationsDisabled(true);
 */
const STORAGE_KEY = 'hhesms.disableAnimations';
const listeners = new Set();

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let disabled = read();

function apply() {
  MotionGlobalConfig.skipAnimations = disabled;
  if (typeof document !== 'undefined') {
    if (disabled) document.documentElement.setAttribute('data-no-motion', '');
    else document.documentElement.removeAttribute('data-no-motion');
  }
}
apply();

export function setAnimationsDisabled(next) {
  disabled = Boolean(next);
  try {
    if (disabled) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked (private window…): the choice still holds until the page is reloaded.
  }
  apply();
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => disabled;

export function useAnimationsDisabled() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
