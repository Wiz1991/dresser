import { useEffect, useState } from 'react';
import { api } from '../../../lib/api.ts';

export function useFetched<Data>(address: string, revision: number): Data | null {
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    let isCurrent = true;

    api<{ data: Data }>('GET', address).then(
      answer => isCurrent && setData(answer.data),
      () => {},
    );

    return () => {
      isCurrent = false;
    };
  }, [address, revision]);

  return data;
}
