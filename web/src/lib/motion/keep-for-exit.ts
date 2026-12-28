import { isMovedByBrowser } from './browser-swipe.ts';

let isHeld = false;

export function withoutMotion(change: () => void) {
  isHeld = true;

  try {
    change();
  } finally {
    isHeld = false;
  }
}

export const canMove = () => !isHeld && !document.hidden;

export function makeGhost(element: HTMLElement) {
  element.inert = true;
  element.dataset.leaving = '';
  element.setAttribute('aria-hidden', 'true');
  element.removeAttribute('role');
  element.removeAttribute('id');
}

export function keepForExit(element: HTMLElement | null) {
  return () => {
    if (!element || !canMove() || isMovedByBrowser()) {
      return;
    }

    for (const animation of element.getAnimations({ subtree: true })) {
      if (!(animation.effect as KeyframeEffect).pseudoElement) {
        animation.commitStyles();
      }
    }

    const scrolled = [...element.querySelectorAll('*')]
      .filter(({ scrollTop }) => scrollTop)
      .map(part => [part, part.scrollTop] as const);

    queueMicrotask(() => {
      if (element.isConnected) {
        return;
      }

      makeGhost(element);
      document.body.append(element);

      for (const [part, top] of scrolled) {
        part.scrollTop = top;
      }

      const ends = element.getAnimations({ subtree: true }).map(({ finished }) => finished);
      Promise.allSettled(ends).then(() => element.remove());
    });
  };
}
