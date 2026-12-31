const SAME_MOMENT = 100;

let movedAt = -Infinity;

export function watchBrowserSwipes() {
  addEventListener('popstate', event => {
    movedAt = event.hasUAVisualTransition ? performance.now() : -Infinity;
  });
}

export const isMovedByBrowser = () => performance.now() - movedAt < SAME_MOMENT;
