// Prices in the currency chosen in Settings.
import { convertPrice } from '../../../domain/prices.ts';
import type { State } from '../../../domain/types.ts';
import { useApp } from './store.tsx';
import { formatMoney } from './words.ts';

type Currencies = Pick<State, 'settings' | 'rates'>;

/** Without a rate for it, a price is shown as it was paid. */
export function formatPrice({ settings, rates }: Currencies, price: number, currency?: string) {
  const shown = settings.currency;
  const converted = convertPrice(price, currency ?? shown, shown, rates);
  return converted === null ? formatMoney(price, currency) : formatMoney(converted, shown);
}

/** The price as it was paid, when that is not what is shown. */
export function formatPaidPrice({ settings, rates }: Currencies, price: number, currency?: string) {
  const isConverted =
    currency &&
    currency !== settings.currency &&
    convertPrice(price, currency, settings.currency, rates) !== null;
  return isConverted ? formatMoney(price, currency) : '';
}

export function usePrice() {
  const { state: state } = useApp();
  return (price: number, currency?: string) => formatPrice(state, price, currency);
}
