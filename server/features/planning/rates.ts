// What prices are worth in the currency somebody chose. A price keeps the currency it was paid in; only what is shown is converted.
// The rates are the reference rates of the European Central Bank, new every working day around 16:00 and without a key.

import { AppError } from '../../../domain/fail.ts';
import { HOUR } from '../../../domain/time.ts';
import type { Rates } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';

const HALF_DAY = 12 * HOUR;
const RETRY_AFTER = 10 * 60_000;
const ratesDown = () =>
  new AppError(
    502,
    'rates_down',
    'The exchange rates did not come. Prices are shown as they were paid.',
  );
/** The same for everybody on this server. */
let latest: { rates?: Rates; triedAt: number; fetching?: Promise<Rates> } = { triedAt: 0 };
/** For tests. */
export const clearRates = () => {
  latest = { triedAt: 0 };
};

export const readRates = (xml: string): Record<string, number> =>
  Object.fromEntries(
    [...xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)]
      .map(([, currency, rate]) => [currency, +rate] as const)
      .filter(([, rate]) => rate > 0),
  );
async function fetchRates(): Promise<Rates> {
  let xml: string;
  try {
    const response = await fetch(
      process.env.RATES_URL || 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
      { signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'dresser' } },
    );
    if (!response.ok) {
      throw ratesDown();
    }
    xml = await response.text();
  } catch {
    throw ratesDown();
  }
  const rates = readRates(xml);
  if (Object.keys(rates).length < 5) {
    throw ratesDown();
  }
  return { at: Date.now(), of: rates };
}

/** Is there a price in another currency, and are the rates on file missing or old? */
export function needsRates({ store }: AppContext): boolean {
  const ownCurrency = store.getSettings().currency;
  const onFile = store.getValue<Rates>('rates');
  if (onFile && Date.now() - onFile.at <= HALF_DAY) {
    return false;
  }
  if (Date.now() - latest.triedAt <= (latest.rates ? 0 : RETRY_AFTER)) {
    return false;
  }
  const isForeign = ({ price, currency }: { price?: number; currency?: string }) =>
    price !== undefined && !!currency && currency !== ownCurrency;
  return (
    store.getAll('item').some(isForeign) ||
    store.getAll('deal').some(isForeign) ||
    store.getAll('watch').some(isForeign)
  );
}
export async function refreshRates({ store }: AppContext) {
  if (!latest.rates || Date.now() - latest.rates.at > HALF_DAY) {
    latest.triedAt = Date.now();
    latest.fetching ??= fetchRates().finally(() => {
      latest.fetching = undefined;
    });
    latest.rates = await latest.fetching;
  }
  store.change(() => store.setValue('rates', latest.rates));
}
