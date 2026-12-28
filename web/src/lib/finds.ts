import { useEffect, useState } from 'react';
import type { FindsInfo } from '../../../domain/types.ts';
import { api } from './api.ts';
import { useApp } from './store.tsx';

export function useFindsInfo(): FindsInfo | null {
  const { state } = useApp();
  const [info, setInfo] = useState<FindsInfo | null>(null);

  useEffect(() => {
    const stop = new AbortController();

    api<{ data: FindsInfo }>('GET', '/api/finds', undefined, stop.signal)
      .then(answer => setInfo(answer.data))
      .catch(() => {});

    return () => stop.abort();
  }, [state.rev]);

  return info;
}
