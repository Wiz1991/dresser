import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { findShownPhoto } from '../../lib/garment.ts';
import { isCalm } from '../../lib/motion/play.ts';
import { type GarmentView, listViews } from './garment-views.ts';

const SCROLL_TIME = 900;
const STANDS_STILL_AFTER = 60;

const wantsSmoothScroll = () => !isCalm();

function putFirst(views: GarmentView[], kind?: string) {
  const first = views.find(view => view.kind === kind);
  return first ? [first, ...views.filter(view => view !== first)] : views;
}

export function useGarmentViews(item: Item) {
  const track = useRef<HTMLDivElement>(null);
  const firstKind = useRef(findShownPhoto(item)?.kind);
  const views = useMemo(() => putFirst(listViews(item), firstKind.current), [item]);
  const [picked, setPicked] = useState(0);
  const [isAdding, setIsAdding] = useState(false);
  const index = Math.min(picked, Math.max(0, views.length - 1));

  const goal = useRef({ index: 0, until: 0 });

  const goTo = (target: number, isSmooth = true) => {
    goal.current = { index: target, until: Date.now() + SCROLL_TIME };

    track.current?.scrollTo({
      left: target * track.current.clientWidth,
      behavior: isSmooth && wantsSmoothScroll() ? 'smooth' : 'instant',
    });

    setPicked(target);
  };

  const knownKinds = useRef(views.map(view => view.kind));

  useLayoutEffect(() => {
    const added = views.findIndex(view => !knownKinds.current.includes(view.kind));
    knownKinds.current = views.map(view => view.kind);

    if (added >= 0) {
      goTo(added, false);
    }
  }, [views]);

  useEffect(() => {
    const stayOnView = () => {
      if (track.current) {
        track.current.scrollLeft = index * track.current.clientWidth;
      }
    };

    addEventListener('resize', stayOnView);
    return () => removeEventListener('resize', stayOnView);
  }, [index]);

  const settling = useRef(0);

  const readScroll = () => {
    if (!track.current) {
      return;
    }

    const reached = Math.round(track.current.scrollLeft / track.current.clientWidth);
    if (reached === goal.current.index || Date.now() > goal.current.until) {
      setPicked(reached);
    }
  };

  const handleScroll = () => {
    clearTimeout(settling.current);
    settling.current = window.setTimeout(readScroll, STANDS_STILL_AFTER);
  };

  const view: GarmentView | undefined = views[index];
  return { views, index, view, track, goTo, setPicked, handleScroll, isAdding, setIsAdding };
}

export type GarmentPictures = ReturnType<typeof useGarmentViews>;
