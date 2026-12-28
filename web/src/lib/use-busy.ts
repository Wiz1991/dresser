import { useState } from 'react';

export function useBusy() {
  const [isBusy, setIsBusy] = useState(false);

  const run = async <T>(action: () => Promise<T>): Promise<T> => {
    setIsBusy(true);

    try {
      return await action();
    } finally {
      setIsBusy(false);
    }
  };

  return [isBusy, run] as const;
}
