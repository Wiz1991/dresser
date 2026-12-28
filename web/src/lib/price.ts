import { convertPrice } from '../../../domain/prices.ts';
import type { State } from '../../../domain/types.ts';
import { useApp } from './store.tsx';
import { formatMoney } from './words.ts';

type Currencies = Pick<State, 'settings' | 'rates'>;

export function formatPrice({ settings, rates }: Currencies, price: number, currency?: string) {
  const shown = settings.currency;
  const converted = convertPrice(price, currency ?? shown, shown, rates);
  return converted === null ? formatMoney(price, currency) : formatMoney(converted, shown);
}

export function formatPaidPrice({ settings, rates }: Currencies, price: number, currency?: string) {
  const isConverted =
    currency &&
    currency !== settings.currency &&
    convertPrice(price, currency, settings.currency, rates) !== null;

  return isConverted ? formatMoney(price, currency) : '';
}

export function usePrice() {
  const { state } = useApp();
  return (price: number, currency?: string) => formatPrice(state, price, currency);
}
