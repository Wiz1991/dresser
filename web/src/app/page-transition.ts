import { flushSync } from 'react-dom';
import { isMovedByBrowser } from '../lib/motion/browser-swipe.ts';
import { withoutMotion } from '../lib/motion/keep-for-exit.ts';
import { isCalm } from '../lib/motion/play.ts';
import { findPicture, namePicture } from '../lib/motion/shared-picture.ts';
import { readRoute } from '../lib/route.ts';
import { SCREENS } from './screens.ts';
import { chooseTurn, type TurnKind } from './transition-kind.ts';

const WIDE = '(min-width: 1024px)';
const PATIENCE = 250;
const LONGEST_TRAIL = 50;

let running: ViewTransition | null = null;
let trail: string[] = [location.hash.slice(1)];

function noteAddress(address: string) {
  const isBack = trail.at(-2) === address;
  trail = isBack ? trail.slice(0, -1) : [...trail, address].slice(-LONGEST_TRAIL);
}

function nameSheet() {
  const sheet = [...document.querySelectorAll<HTMLElement>('[data-slot=sheet]')].at(-1);
  const veil = [...document.querySelectorAll<HTMLElement>('[data-slot=veil]')].at(-1);
  sheet?.style.setProperty('view-transition-name', 'sheet');
  veil?.style.setProperty('view-transition-name', 'veil');
  return !!sheet;
}

const getGarment = (from: string, to: string) => {
  const garments = [to, from].map(readRoute).filter(({ name }) => name === 'item');
  return garments.length === 1 ? garments[0].id : undefined;
};

function move(kind: TurnKind, garment: string | undefined, show: () => void) {
  const root = document.documentElement;
  const hasSheet = nameSheet();
  const picture = garment && !isCalm() ? findPicture(garment) : undefined;
  const forgetOld = picture && namePicture(picture);
  let forgetNew: (() => void) | undefined;
  root.dataset.turn = isCalm() || hasSheet || picture ? 'fade' : kind;

  const transition = document.startViewTransition(() => {
    withoutMotion(() => flushSync(show));
    forgetOld?.();
    const target = picture && garment && findPicture(garment);
    forgetNew = target ? namePicture(target) : undefined;
  });

  running = transition;
  transition.ready.catch(() => {});

  const tidyUp = () => {
    forgetNew?.();

    if (running === transition) {
      running = null;
      delete root.dataset.turn;
    }
  };

  transition.finished.then(tidyUp, tidyUp);
}

const waitFor = (loading: Promise<unknown>) =>
  Promise.race([loading.catch(() => {}), new Promise(resolve => setTimeout(resolve, PATIENCE))]);

function turnNow(from: string, to: string, show: () => void) {
  const before = trail.at(-2);
  noteAddress(to);
  const wasMoved = isMovedByBrowser();
  running?.skipTransition();
  const kind = chooseTurn({ from, to, before, isWide: matchMedia(WIDE).matches });
  const canMove = 'startViewTransition' in document && !document.hidden && !wasMoved;

  if (kind && canMove) {
    move(kind, getGarment(from, to), show);
  } else if (wasMoved) {
    withoutMotion(() => flushSync(show));
  } else {
    show();
  }
}

let latest = 0;

export function changePage(from: string, to: string, show: () => void) {
  latest += 1;
  const own = latest;
  const { name } = readRoute(to);
  const screen = Object.hasOwn(SCREENS, name) ? SCREENS[name] : SCREENS.today;

  if (screen.isLoaded()) {
    turnNow(from, to, show);
    return;
  }

  waitFor(screen.load()).then(() => {
    if (own === latest) {
      turnNow(from, to, show);
    }
  });
}
