import { useEffect, useRef, useState } from 'react';
import { getWardrobeDay } from '../../../../domain/time.ts';
import { MINUTE } from './use-minute.ts';

const DIMS_AFTER = 2 * MINUTE;
const STARTS_OVER_AFTER = 5 * MINUTE;

function findOpenedAt() {
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return visit?.type === 'reload' ? 0 : Date.now();
}

function useDarkTheme(isLate: boolean) {
  useEffect(() => {
    const { dataset } = document.documentElement;
    if (!isLate || dataset.theme) {
      return;
    }

    dataset.theme = 'dark';

    return () => {
      delete dataset.theme;
    };
  }, [isLate]);
}

interface NightOptions {
  now: number;
  minute: number;
  startOver: () => void;
}

export function useNight({ now, minute, startOver }: NightOptions) {
  const [touchedAt, setTouchedAt] = useState(findOpenedAt);
  const [isAskedFor, setIsAskedFor] = useState(false);
  const lastTouch = useRef(0);
  const hour = new Date(now).getHours();
  const isLate = hour >= 22 || hour < 6;
  const isUntouched = Date.now() - touchedAt > DIMS_AFTER;
  const isBlack = isAskedFor || (isLate && isUntouched);
  useDarkTheme(isLate);

  useEffect(() => {
    if (isBlack) {
      return;
    }

    const noteTouch = () => {
      lastTouch.current = Date.now();

      if (isLate) {
        setTouchedAt(Date.now());
      }
    };

    document.addEventListener('pointerdown', noteTouch);
    document.addEventListener('keydown', noteTouch);

    return () => {
      document.removeEventListener('pointerdown', noteTouch);
      document.removeEventListener('keydown', noteTouch);
    };
  }, [isLate, isBlack]);

  const [, setRenderCount] = useState(0);

  useEffect(() => {
    if (!isLate || isBlack) {
      return;
    }

    const timer = setTimeout(() => setRenderCount(count => count + 1), DIMS_AFTER + 500);
    return () => clearTimeout(timer);
  }, [touchedAt, isLate, isBlack]);

  useEffect(() => {
    if (isBlack) {
      startOver();
      scrollTo(0, 0);
    }
  }, [isBlack]);

  useEffect(() => {
    if (Date.now() - lastTouch.current > STARTS_OVER_AFTER) {
      startOver();
    }
  }, [minute]);

  useEffect(startOver, [getWardrobeDay(now)]);

  const wake = () => {
    lastTouch.current = Date.now();
    setIsAskedFor(false);
    setTouchedAt(Date.now());
  };

  return {
    isLate,
    isBlack,
    darken: () => setIsAskedFor(true),
    wake,
    isQuietFor: (duration: number) => Date.now() - lastTouch.current > duration,
  };
}
