import { useEffect, useSyncExternalStore } from 'react';

/**
 * A minimal shared cache for one server resource (e.g. "all departments"). It's what used to be a
 * `useState` in App.jsx, passed down through props — except that any component can now read it
 * through a hook, it loads asynchronously, and it knows its own loading/error status.
 *
 *   const departmentsStore = createResourceStore(() => api.getDepartments());
 *   const { data, status, error } = useResource(departmentsStore); // loads on first use
 *   await departmentsStore.invalidate(); // after a mutation: refetch (or refetch on next use)
 *
 * State: { data, status: 'idle' | 'loading' | 'success' | 'error', error, revision }
 *   - data is kept while refetching, so the UI doesn't flash back to a spinner after every save
 *     (a failed *re*fetch keeps the old data and only sets `error`).
 *   - revision increases on every invalidate(); queries that derive from this resource (the
 *     paginated employee list, say) include it in their key so they refetch too.
 *
 * Deliberately tiny — no retries, polling or garbage collection. If those needs ever appear, this
 * file is the one place to swap in a library such as TanStack Query.
 */

const registry = new Set();

const INITIAL_STATE = { data: undefined, status: 'idle', error: null, revision: 0 };

export function createResourceStore(load) {
  let state = INITIAL_STATE;
  let inflight = null;
  let stale = false;
  let consumers = 0; // mounted components that need the data (not just the revision)
  const listeners = new Set();

  const setState = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const fetchFresh = () => {
    const request = load().then(
      (data) => {
        if (inflight === request) {
          inflight = null;
          stale = false;
          setState({ data, status: 'success', error: null });
        }
        return data;
      },
      (error) => {
        if (inflight === request) {
          inflight = null;
          setState({ status: state.data === undefined ? 'error' : 'success', error });
        }
        throw error;
      }
    );
    inflight = request;
    if (state.data === undefined) setState({ status: 'loading', error: null });
    return request;
  };

  const store = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,

    /** Starts a load if nothing is loaded yet (or it was invalidated while nobody was looking). */
    ensure() {
      if (!inflight && (state.status === 'idle' || stale)) fetchFresh().catch(() => {});
    },

    /** Marks a component as needing the data (loads it if necessary); returns the release function. */
    retain() {
      consumers += 1;
      store.ensure();
      return () => {
        consumers -= 1;
      };
    },

    /** Retry after an error, or force a refresh. */
    reload: () => fetchFresh(),

    /**
     * The server data changed: bump `revision`, and refetch now if anything on screen uses the
     * data (resolving once it has), otherwise on next use. Never rejects — a failed refetch keeps
     * the previous data and records `error`.
     */
    async invalidate() {
      inflight = null;
      setState({ revision: state.revision + 1 });
      if (consumers === 0) {
        stale = state.status !== 'idle';
        return;
      }
      await fetchFresh().catch(() => {});
    },

    /** Replaces the cached data directly — for optimistic updates and session changes. */
    setData(data) {
      setState({ data, status: 'success', error: null });
    },

    /** Back to "never loaded" — on sign-out, so the next user doesn't see the previous one's data. */
    reset() {
      inflight = null;
      stale = false;
      state = INITIAL_STATE;
      listeners.forEach((listener) => listener());
    },
  };

  registry.add(store);
  return store;
}

/** Forgets every cached resource except the ones in `keep`. */
export function resetStores({ keep = [] } = {}) {
  registry.forEach((store) => {
    if (!keep.includes(store)) store.reset();
  });
}

export const isPending = (status) => status === 'idle' || status === 'loading';

/**
 * Reads a store (loading it on first use) and re-renders whenever it changes. Every resource hook
 * returns this same shape: { data, hasData, status, error, isLoading, reload } — `data` is
 * `fallback` until the first load succeeds (`hasData` says whether it has).
 */
export function useResource(store, fallback) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => store.retain(), [store]);
  return {
    data: state.data === undefined ? fallback : state.data,
    hasData: state.data !== undefined,
    status: state.status,
    error: state.error,
    isLoading: isPending(state.status),
    reload: store.reload,
  };
}

/**
 * Folds several hook results ({ hasData, isLoading, status, error, reload }) into one for
 * components/DataState.jsx: loading until all have data, in error if any failed, and a retry that
 * reloads every failed one. A background refetch of something already loaded (after a save, say)
 * doesn't count as loading — the screen keeps showing the current data instead of a spinner.
 */
export function combineResources(...resources) {
  const failed = resources.filter((r) => r.error && r.status === 'error');
  return {
    isLoading: resources.some((r) => r.isLoading && !r.hasData && r.status !== 'error'),
    error: failed[0]?.error ?? null,
    reload: () => failed.forEach((r) => r.reload?.()),
  };
}

/** Just the store's revision — for queries that must refetch when the resource changes, without loading it. */
export function useRevision(store) {
  return useSyncExternalStore(store.subscribe, () => store.getSnapshot().revision);
}
