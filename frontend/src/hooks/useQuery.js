import { useCallback, useEffect, useState } from 'react';

/**
 * A one-off (not shared) async read, re-run whenever `params` or `revision` change — for data
 * that's specific to one screen: a page of employees, one employee, one schedule.
 *
 *   const { data, status, error, isLoading, reload } = useQuery(getEmployees, { page, search }, { revision });
 *
 * `fetcher` must be a stable function (a module-level API call); `params` must be JSON-serializable.
 * While a new request is in flight the previous `data` stays available (so a table can keep
 * showing the last page instead of flashing empty) — check `isLoading` to show progress.
 */
export default function useQuery(fetcher, params, { revision = 0, enabled = true } = {}) {
  const paramsKey = JSON.stringify(params ?? null);
  const [reloadCount, setReloadCount] = useState(0);
  const requestKey = `${paramsKey}|${revision}|${reloadCount}`;
  const [result, setResult] = useState({ key: null, data: undefined, error: null });

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    fetcher(JSON.parse(paramsKey)).then(
      (data) => {
        if (active) setResult({ key: requestKey, data, error: null });
      },
      (error) => {
        if (active) setResult((previous) => ({ key: requestKey, data: previous.data, error }));
      }
    );
    return () => {
      active = false;
    };
  }, [fetcher, paramsKey, requestKey, enabled]);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);
  const settled = result.key === requestKey;

  return {
    data: result.data,
    hasData: result.data !== undefined,
    error: settled ? result.error : null,
    status: !settled ? 'loading' : result.error ? 'error' : 'success',
    isLoading: !settled,
    reload,
  };
}
