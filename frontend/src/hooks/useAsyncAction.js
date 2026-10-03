import { useCallback, useState } from 'react';

/**
 * Pending/error bookkeeping for one async action — a Save or Delete button backed by an API call.
 *
 *   const save = useAsyncAction();
 *   const failure = await save.run(() => onSave(...)); // null on success, the error otherwise
 *   <Button loading={save.pending}>Save</Button>
 *   {save.error && <Alert>{getErrorMessage(save.error)}</Alert>}
 */
export default function useAsyncAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback(async (action) => {
    setPending(true);
    setError(null);
    try {
      await action();
      return null;
    } catch (failure) {
      setError(failure);
      return failure;
    } finally {
      setPending(false);
    }
  }, []);

  const reset = useCallback(() => setError(null), []);

  return { run, pending, error, reset };
}
