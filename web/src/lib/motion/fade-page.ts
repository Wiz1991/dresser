import { flushSync } from 'react-dom';
import { withoutMotion } from './keep-for-exit.ts';

export function fadePage(change: () => void) {
  const show = () => withoutMotion(() => flushSync(change));

  if (!('startViewTransition' in document) || document.hidden) {
    show();
    return;
  }

  const { ready } = document.startViewTransition(show);
  ready.catch(() => {});
}
