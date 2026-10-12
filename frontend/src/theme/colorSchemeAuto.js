import { useEffect, useSyncExternalStore } from 'react';
import { useMantineColorScheme } from '@mantine/core';

/**
 * "Automatic dark mode" (Settings › General): a per-browser preference, kept in localStorage like
 * "Disable animations". While it's on the app is dark from DARK_FROM (18:00) to DARK_UNTIL (06:00)
 * and light the rest of the day, switching on the hour without a reload; public/color-scheme.js
 * applies it before the first paint too. Choosing light or dark yourself (the sidebar's moon / sun)
 * turns it off.
 *
 *   const auto = useColorSchemeAuto();
 *   setColorSchemeAuto(true);
 *   <AutoColorScheme />   // once, inside MantineProvider (App.jsx)
 */
const STORAGE_KEY = 'hhesms.colorSchemeAuto';
export const DARK_FROM = 18;
export const DARK_UNTIL = 6;
const listeners = new Set();

/** The scheme for a moment of the day: 'dark' from DARK_FROM to DARK_UNTIL, 'light' otherwise. */
export const schemeAt = (date) => {
  const hour = date.getHours();
  return hour >= DARK_FROM || hour < DARK_UNTIL ? 'dark' : 'light';
};

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let auto = read();

export function setColorSchemeAuto(next) {
  auto = Boolean(next);
  try {
    if (auto) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked (private window…): the choice still holds until the page is reloaded.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => auto;

export function useColorSchemeAuto() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** While automatic dark mode is on, keeps the scheme matching the time of day (checked each minute). */
export function AutoColorScheme() {
  const enabled = useColorSchemeAuto();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  useEffect(() => {
    if (!enabled) return undefined;
    const follow = () => {
      const wanted = schemeAt(new Date());
      if (wanted !== colorScheme) setColorScheme(wanted);
    };
    follow();
    const timer = setInterval(follow, 60_000);
    return () => clearInterval(timer);
  }, [enabled, colorScheme, setColorScheme]);
  return null;
}
