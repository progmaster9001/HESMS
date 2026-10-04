import { useEffect, useRef } from 'react';

/**
 * The browser's (or phone's) Back button, caught for things that should handle it before the
 * page itself goes back: an open dialog closes, and on a phone, a top-level page opens the sidebar
 * first. See useBackButton below.
 *
 * How: while anything wants Back, one extra history entry (a "guard": the same URL, flagged in
 * history.state) sits on top of the current one. Back pops the guard instead of leaving the page,
 * and the topmost layer handles it. When nothing wants Back any more the guard is taken off again.
 * The guard copies React Router's own state (location key and index), so to the router popping it
 * is a no-op: same location, nothing re-mounts.
 *
 * Browsers skip history entries a page adds before the user has interacted with it (so a page can't
 * trap Back), so the guard waits for the first tap, click or key press after a page load.
 *
 * A guard can end up buried, e.g. a dialog that closes and navigates in the same click leaves
 * [page, guard, next page]. Coming back onto it later is handled the same way: it's kept if
 * something wants Back there, and skipped otherwise.
 *
 * The page can also change its own address while a guard is on top (the Employees search writes
 * it into the URL): React Router then *replaces* the guard entry. That replacement keeps the guard
 * (see the replaceState wrapper below), and stepping off the guard first brings the entry under
 * it up to the latest address, so Back never undoes it.
 */
const GUARD = 'hhesmsBackGuard';
// On a guard: the router key of the entry under it (how stepping off it onto that entry is recognised).
const GUARD_BASE = 'hhesmsBackGuardBase';

// Active layers, in the order they started catching Back. The top one (highest priority, then
// latest) handles the next Back.
let layers = [];
// Back presses we made ourselves (to take a guard off), whose popstate shouldn't count as the user's.
let pendingOwnBacks = 0;
let lastWasGuard = false;
let guardBaseKey = null;
// The guard's address when the page replaced it since (null while unchanged).
let guardUrl = null;
let syncQueued = false;

const isGuard = (state) => Boolean(state?.[GUARD]);
const hasUserActivation = () => window.navigator.userActivation?.hasBeenActive ?? true;

function topLayer() {
  return layers.reduce((top, layer) => (!top || layer.priority >= top.priority ? layer : top), null);
}

/** Puts a guard on top while any layer wants Back, and takes it off once none does. */
function sync() {
  syncQueued = false;
  if (pendingOwnBacks > 0) return; // its popstate syncs again once it lands
  const onGuard = isGuard(window.history.state);
  if (layers.length > 0 && !onGuard) {
    if (!hasUserActivation()) return; // retried on the first interaction (see below)
    const state = window.history.state;
    guardBaseKey = state?.key ?? null;
    guardUrl = null;
    window.history.pushState({ ...state, [GUARD]: true, [GUARD_BASE]: guardBaseKey }, '', window.location.href);
    lastWasGuard = true;
  } else if (layers.length === 0 && onGuard) {
    pendingOwnBacks += 1;
    window.history.back();
  }
}

function queueSync() {
  if (syncQueued) return;
  syncQueued = true;
  queueMicrotask(sync);
}

function handlePopState(event) {
  const state = event.state;
  const nowGuard = isGuard(state);
  const leftGuard = lastWasGuard && !nowGuard && (state?.key ?? null) === guardBaseKey;
  // Off the guard onto the entry under it: if the page changed its address meanwhile, that entry
  // takes it too, before the router reads it (this listener runs before the router's).
  if (leftGuard && guardUrl && guardUrl !== window.location.href) nativeReplaceState(state, '', guardUrl);
  if (pendingOwnBacks > 0) {
    pendingOwnBacks -= 1;
  } else if (leftGuard) {
    // The user pressed Back off our guard, so it's theirs to handle, not a page change.
    topLayer()?.onBackRef.current();
  }
  lastWasGuard = nowGuard;
  if (nowGuard) guardBaseKey = state?.[GUARD_BASE] ?? state?.key ?? null;
  guardUrl = nowGuard ? window.location.href : null;
  queueSync();
}

// The page's own replaceState calls (React Router, for in-page address changes) keep a guard a
// guard, and note its new address for when it's stepped off (see handlePopState).
let nativeReplaceState = null;
if (typeof window !== 'undefined') {
  nativeReplaceState = window.history.replaceState.bind(window.history);
  window.history.replaceState = (state, title, url) => {
    const current = window.history.state;
    if (isGuard(current) && state && typeof state === 'object' && !isGuard(state)) {
      nativeReplaceState({ ...state, [GUARD]: true, [GUARD_BASE]: current[GUARD_BASE] ?? null }, title, url);
      guardUrl = window.location.href;
      return;
    }
    nativeReplaceState(state, title, url);
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', handlePopState);
  for (const type of ['click', 'keydown', 'pointerup', 'touchend']) {
    window.addEventListener(type, () => layers.length > 0 && queueSync(), { capture: true, passive: true });
  }
  // A reload while on a guard keeps it in history; sync() removes it unless something wants Back.
  lastWasGuard = isGuard(window.history.state);
  if (lastWasGuard) guardBaseKey = window.history.state?.[GUARD_BASE] ?? window.history.state?.key ?? null;
  queueSync();
}

/**
 * While `active`, the Back button calls `onBack` instead of going back a page. Whatever started
 * most recently (among the highest `priority`) gets it first: dialogs use priority 1, so they're
 * closed before a page-level handler (priority 0) such as the phone's sidebar.
 *
 *   useBackButton(opened, onClose, 1);
 */
export function useBackButton(active, onBack, priority = 0) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    if (!active) return undefined;
    const layer = { priority, onBackRef };
    layers = [...layers, layer];
    queueSync();
    return () => {
      layers = layers.filter((l) => l !== layer);
      queueSync();
    };
  }, [active, priority]);
}
