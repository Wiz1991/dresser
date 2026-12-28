import { type SyntheticEvent, useRef } from 'react';
import { fadeIn } from './play.ts';

const SOON = 120;

export function useSoftArrival() {
  const waitingSince = useRef<number | null>(null);
  waitingSince.current ??= performance.now();

  return ({ currentTarget }: SyntheticEvent<HTMLImageElement>) => {
    const isLate = performance.now() - waitingSince.current! > SOON;
    waitingSince.current = Number.POSITIVE_INFINITY;
    currentTarget.decoding = 'sync';

    if (isLate) {
      fadeIn(currentTarget);
    }
  };
}
