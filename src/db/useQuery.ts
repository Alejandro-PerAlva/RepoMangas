import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { dbSubscribe, dbVersion, type DbChannel } from './client';

const DEFAULT_CHANNELS: DbChannel[] = ['all'];

/**
 * Runs `fn` on mount, on dep change, and whenever any subscribed DB channel is mutated.
 * When `enabled` is false (e.g. an unfocused tab), queries are paused; if any channel
 * invalidates or deps change while paused, it re-runs automatically upon returning to `enabled = true`.
 */
export function useQuery<T>(
  fn: () => Promise<T>,
  deps: unknown[],
  initial: T,
  channels: DbChannel[] = DEFAULT_CHANNELS,
  enabled = true,
) {
  const chKey = channels.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableChannels = useMemo(() => channels, [chKey]);
  const subscribe = useCallback((l: () => void) => dbSubscribe(stableChannels, l), [stableChannels]);
  const getSnapshot = useCallback(() => dbVersion(stableChannels), [stableChannels]);
  const v = useSyncExternalStore(subscribe, getSnapshot);

  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [manualTick, setManualTick] = useState(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const lastRunAt = useRef(0);
  const lastFetched = useRef<{ v: number; manualTick: number; run: (() => Promise<T>) | null; done: boolean }>({
    v: -1,
    manualTick: -1,
    run: null,
    done: false,
  });

  useEffect(() => {
    if (!enabled) return;

    const prev = lastFetched.current;
    const isStale = !prev.done || prev.v !== v || prev.manualTick !== manualTick || prev.run !== run;
    if (!isStale) return;

    let alive = true;
    const immediate = !prev.done || prev.run !== run || prev.manualTick !== manualTick;
    const wait = immediate ? 0 : Math.max(0, lastRunAt.current + 100 - Date.now());

    const t = setTimeout(() => {
      lastRunAt.current = Date.now();
      run()
        .then((d) => {
          if (!alive) return;
          lastFetched.current = { v, manualTick, run, done: true };
          setData(d);
          setError(null);
        })
        .catch((e) => {
          if (!alive) return;
          setError(e instanceof Error ? e : new Error(String(e)));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, wait);

    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [run, v, manualTick, enabled]);

  const refetch = useCallback(() => {
    setLoading(true);
    setManualTick((n) => n + 1);
  }, []);

  return { data, loading, error, refetch };
}
