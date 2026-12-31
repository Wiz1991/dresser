interface RunningFakes {
  env: Record<string, string>;
  urls: Record<string, string>;
}

export const fakes = (): RunningFakes =>
  JSON.parse(process.env.E2E_FAKES ?? '{"env":{},"urls":{}}');

export const RATES = { GBP: 0.8, USD: 1.25, SEK: 11, CHF: 0.95, JPY: 160, PLN: 4.25 };

export const fakeUrl = (name: string) => fakes().urls[name];
