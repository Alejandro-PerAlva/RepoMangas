import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function localTodayISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Devuelve la fecha local actual (YYYY-MM-DD) y se actualiza automáticamente
 * al cruzar la medianoche o cuando la app vuelve a primer plano.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => localTodayISO());

  useEffect(() => {
    const sync = () => {
      const next = localTodayISO();
      setToday((prev) => (prev === next ? prev : next));
    };

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });

    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const ms = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const timer = setTimeout(sync, ms);

    return () => {
      sub.remove();
      clearTimeout(timer);
    };
  }, [today]);

  return today;
}
