/** A list from the API, reloaded on demand. An answer for an earlier path is ignored. */
import { useCallback, useEffect, useState } from 'react';
import { all } from '../production/api.js';

interface Result<T> { path: string; items: T[]; error: string; loaded: boolean }

export function useList<T>(path: string | null) {
  const [result, setResult] = useState<Result<T>>();
  const [version, setVersion] = useState(0);
  /** Counts answers, so that polling waits for one before asking again. */
  const [settled, setSettled] = useState(0);

  useEffect(() => {
    if (!path) return;
    let stale = false;
    all<T>(path).then(
      (items) => {
        if (stale) return;
        setResult({ path, items, error: '', loaded: true });
        setSettled((n) => n + 1);
      },
      (e: Error) => {
        if (stale) return;
        // Keep what was last shown; the API may only be restarting.
        setResult((old) => ({ path, items: old?.path === path ? old.items : [], loaded: old?.path === path && old.loaded, error: e.message }));
        setSettled((n) => n + 1);
      },
    );
    return () => void (stale = true);
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = result && result.path === path ? result : undefined;
  return {
    items: current?.items ?? [],
    error: current?.error ?? '',
    loading: path !== null && !current,
    /** True once the list has been read, so that "empty" is not claimed after a failure. */
    loaded: current?.loaded ?? false,
    settled,
    reload,
  };
}

/** Reloads every second while `active`. */
export function usePolling(active: boolean, settled: number, reload: () => void) {
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(reload, 1_000);
    return () => clearTimeout(timer);
  }, [active, settled, reload]);
}
