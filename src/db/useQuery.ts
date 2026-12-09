import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { dbSubscribe, dbVersion, type DbChannel } from './client';

const DEFAULT_CHANNELS: DbChannel[] = ['all'];

/** Runs `fn` on mount, on dep change, and whenever any subscribed DB channel is mutated. */
export function useQuery<T>(
  fn: () => Promise<T>,
  deps: unknown[],
  initial: T,
  channels: DbChannel[] = DEFAULT_CHANNELS,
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
  const last = useRef(0);

  useEffect(() => {
    let alive = true;
    const wait = Math.max(0, last.current + 100 - Date.now());
    const t = setTimeout(() => {
      last.current = Date.now();
      run()
        .then((d) => {
          if (!alive) return;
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
    }, v === 0 && manualTick === 0 ? 0 : wait);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [run, v, manualTick]);

  const refetch = useCallback(() => {
    setLoading(true);
    setManualTick((n) => n + 1);
  }, []);

  return { data, loading, error, refetch };
}
