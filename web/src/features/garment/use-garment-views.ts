import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { findShownPhoto } from '../../lib/garment.ts';
import { isCalm } from '../../lib/motion/play.ts';
import { useApp } from '../../lib/store.tsx';
import { type GarmentView, splitViews } from './garment-views.ts';

const SCROLL_TIME = 900;
const STANDS_STILL_AFTER = 60;

const wantsSmoothScroll = () => !isCalm();

function putFirst(views: GarmentView[], kind?: string) {
  const first = views.find(view => view.kind === kind);
  return first ? [first, ...views.filter(view => view !== first)] : views;
}

export function useGarmentViews(item: Item) {
  const { shopPictures } = useApp().state;
  const track = useRef<HTMLDivElement>(null);
  const firstKind = useRef(findShownPhoto(item)?.kind);

  const { views, ownPhotos } = useMemo(() => {
    const split = splitViews(item, shopPictures);
    return { ...split, views: putFirst(split.views, firstKind.current) };
  }, [item, shopPictures]);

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

  const view: GarmentView | undefined = views[index];
  const knownKinds = useRef(views.map(view => view.kind));
  const openKind = useRef(view?.kind);

  useLayoutEffect(() => {
    const added = views.findIndex(view => !knownKinds.current.includes(view.kind));
    knownKinds.current = views.map(view => view.kind);

    const target = added >= 0 ? added : views.findIndex(view => view.kind === openKind.current);
    if (target >= 0 && target !== index) {
      goTo(target, false);
    }
  }, [views]);

  useLayoutEffect(() => {
    openKind.current = view?.kind;
  }, [view?.kind]);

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

  return {
    views,
    ownPhotos,
    index,
    view,
    track,
    goTo,
    setPicked,
    handleScroll,
    isAdding,
    setIsAdding,
  };
}

export type GarmentPictures = ReturnType<typeof useGarmentViews>;
