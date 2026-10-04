import * as api from '../api/auth';
import { resetStores, useResource } from './resourceStore';
import { brandingSettingsStore, sessionStore } from './stores';

/**
 * Who's signed in. On startup it asks the API for the current session (GET /auth/me) — the
 * backend keeps sessions in an HttpOnly cookie, so a reload doesn't sign anyone out.
 *
 *   const { data: user, isLoading } = useSession(); // user is null when signed out
 */
export function useSession() {
  return useResource(sessionStore, null);
}

/** Resolves with the user, or rejects with an ApiError (UNAUTHORIZED for wrong credentials). */
export async function login(username, password, { onSuccess } = {}) {
  const user = await api.login(username, password);
  // Runs before the app replaces the sign-in screen (e.g. to choose the page it opens on).
  onSuccess?.(user);
  sessionStore.setData(user);
  return user;
}

/** Ends the session and forgets every cached resource, so the next user starts clean. */
export async function logout() {
  try {
    await api.logout();
  } finally {
    resetStores({ keep: [sessionStore, brandingSettingsStore] });
    sessionStore.setData(null);
  }
}
