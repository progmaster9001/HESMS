import { useSyncExternalStore } from 'react';
import { MotionGlobalConfig } from 'framer-motion';

/**
 * How much the app moves (Settings › General › Animations): a per-browser preference, kept in
 * localStorage — not an app-wide setting.
 *
 *   'full'    everything (the default) — entrances too: cards and sections rising in, counts rolling
 *             up, charts and bars growing, a list's rows coming in one by one.
 *   'subtle'  only movement that shows what changed: page and tab changes, a month sliding in,
 *             sliding highlights, dialogs and menus, notifications, the loader. No entrances.
 *   'off'     nothing moves but the loader: <html data-no-motion> stops every CSS transition and
 *             animation (motion.css), framer-motion skips its animations, and App.jsx gives
 *             Mantine's modals, drawers and menus no transition.
 *
 * A computer set to reduce motion makes 'full' act as 'subtle'. <html data-motion> holds the level
 * in effect, for CSS: an entrance animation is switched off outside 'full' with
 * `:global(:root:not([data-motion='full'])) .x { animation: none; }` in its module.
 *
 *   const level = useMotionLevel();          // in effect: 'full' | 'subtle' | 'off'
 *   const entrances = useEntranceMotion();   // level === 'full'
 *   setMotionLevel('subtle');
 */
export const MOTION_LEVELS = ['off', 'subtle', 'full'];
const STORAGE_KEY = 'hesms.motionLevel';
// The earlier on/off switch ("Disable animations"): '1' becomes 'off'.
const OLD_KEY = 'hesms.disableAnimations';
const listeners = new Set();

function read() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (MOTION_LEVELS.includes(saved)) return saved;
    if (localStorage.getItem(OLD_KEY) === '1') return 'off';
  } catch {
    // Storage blocked: the default.
  }
  return 'full';
}

const reducedQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

let chosen = read();
let state = { chosen, reduced: Boolean(reducedQuery?.matches), level: chosen };

function apply() {
  const reduced = Boolean(reducedQuery?.matches);
  const level = chosen === 'full' && reduced ? 'subtle' : chosen;
  state = { chosen, reduced, level };
  MotionGlobalConfig.skipAnimations = level === 'off';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-motion', level);
    if (level === 'off') document.documentElement.setAttribute('data-no-motion', '');
    else document.documentElement.removeAttribute('data-no-motion');
  }
}
apply();

const notify = () => listeners.forEach((listener) => listener());
reducedQuery?.addEventListener?.('change', () => {
  apply();
  notify();
});

export function setMotionLevel(next) {
  if (!MOTION_LEVELS.includes(next)) return;
  chosen = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
    localStorage.removeItem(OLD_KEY);
  } catch {
    // Storage blocked (private window…): the choice still holds until the page is reloaded.
  }
  apply();
  notify();
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getState = () => state;

/** { chosen, reduced, level }: what was picked, whether the computer asks for reduced motion, and the level in effect. */
export function useMotionPreference() {
  return useSyncExternalStore(subscribe, getState);
}

/** The level in effect: 'full' | 'subtle' | 'off'. */
export function useMotionLevel() {
  return useMotionPreference().level;
}

/** Whether entrances play (cards rising in, counts rolling up, charts growing…): only at 'full'. */
export function useEntranceMotion() {
  return useMotionLevel() === 'full';
}

/** Whether nothing should move (Animations: Off). */
export function useAnimationsDisabled() {
  return useMotionLevel() === 'off';
}
