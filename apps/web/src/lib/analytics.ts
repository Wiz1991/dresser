type Client = typeof import('./posthog.ts');

interface Visitor {
  key: string;
  who: string;
  role: string;
}

export type Details = Record<string, string | number | boolean>;

let client: Promise<Client | undefined> | undefined;
let isWanted = false;
let openedAlert: string | null = null;

export function noteAlertOpening() {
  const address = new URL(location.href);
  openedAlert = address.searchParams.get('alert');

  if (openedAlert) {
    address.searchParams.delete('alert');
    history.replaceState(history.state, '', address);
  }
}

export const allowAnalytics = (isAllowed: boolean) => {
  isWanted = isAllowed;

  if (isAllowed && openedAlert) {
    countEvent('alert opened', { kind: openedAlert });
    openedAlert = null;
  }
};

export const startAnalytics = (visitor: Visitor) => {
  client ??= import('./posthog.ts').then(
    loaded => {
      loaded.startPosthog(visitor, () => isWanted);
      return loaded;
    },
    () => undefined,
  );
};

export const countScreen = (screen: string) => {
  client?.then(loaded => loaded?.captureScreen(screen));
};

export const countEvent = (event: string, details: Details = {}) => {
  client?.then(loaded => loaded?.captureEvent(event, details));
};

export const reportProblem = (error: Error) => {
  client?.then(loaded => loaded?.captureProblem(error));
};
