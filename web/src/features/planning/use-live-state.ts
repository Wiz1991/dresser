import { useEffect, useMemo, useState } from 'react';
import type { State } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

const TWO_MINUTES = 120_000;

export function useNow(interval = 15_000) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, interval);
    document.addEventListener('visibilitychange', update);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [interval]);

  return now;
}

export function useLiveState(now: number): State {
  const { state } = useApp();
  const stepsBehind = Math.floor(Math.max(0, now - state.now) / TWO_MINUTES);
  return useMemo(() => (stepsBehind ? { ...state, now } : state), [state, stepsBehind]);
}
