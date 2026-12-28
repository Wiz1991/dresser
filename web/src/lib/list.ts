import { useRef, useState } from 'react';

type Change<T> = (list: T[]) => T[];

export function useList<T>(
  saved: T[],
  send: (list: T[], text: string) => Promise<unknown>,
): [T[], (change: Change<T>, text?: string) => void] {
  const [unsaved, setUnsaved] = useState<T[] | null>(null);
  const latest = useRef(saved);
  const changeCount = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  if (!unsaved) {
    latest.current = saved;
  }

  const update = (change: Change<T>, text = 'Saved') => {
    const next = change(latest.current);
    latest.current = next;
    changeCount.current += 1;
    const number = changeCount.current;
    setUnsaved(next);

    queue.current = queue.current
      .then(() => send(next, text))
      .catch(() => {})
      .finally(() => {
        if (number === changeCount.current) {
          setUnsaved(null);
        }
      });
  };

  return [unsaved ?? saved, update];
}
