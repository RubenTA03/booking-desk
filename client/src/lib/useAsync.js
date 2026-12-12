// Loads data with loading / error states and a reload() function. Ignores answers that arrive
// after the component changed its inputs (no flicker from stale requests).
import { useCallback, useEffect, useRef, useState } from 'react';

export function useAsync(loader, deps) {
  const [state, setState] = useState({ loading: true, error: null, data: undefined });
  const counter = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);

  const reload = useCallback(async ({ quiet = false } = {}) => {
    const id = ++counter.current;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await run();
      if (id === counter.current) setState({ loading: false, error: null, data });
    } catch (error) {
      if (id === counter.current) setState((s) => ({ ...s, loading: false, error }));
    }
  }, [run]);

  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload, setData: (next) => setState((s) => ({ ...s, data: typeof next === 'function' ? next(s.data) : next })) };
}
