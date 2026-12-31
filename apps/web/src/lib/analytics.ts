type Client = typeof import('./posthog.ts');

interface Visitor {
  key: string;
  who: string;
  role: string;
}

let client: Promise<Client | undefined> | undefined;
let isWanted = false;

export const allowAnalytics = (isAllowed: boolean) => {
  isWanted = isAllowed;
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

export const reportProblem = (error: Error) => {
  client?.then(loaded => loaded?.captureProblem(error));
};
