// Amounts in another currency.
import type { Rates } from './types.ts';

/** How many decimals a currency has. */
const getDecimals = (currency: string) => {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
};
/** An amount in another currency, or null when there is no rate for one of the two. */
export function convertPrice(
  amount: number,
  from: string,
  to: string,
  rates?: Rates | null,
): number | null {
  if (from === to) {
    return amount;
  }
  const getRate = (currency: string) => (currency === 'EUR' ? 1 : rates?.of[currency]);
  const fromRate = getRate(from);
  const toRate = getRate(to);
  if (!rates || !fromRate || !toRate) {
    return null;
  }
  const smallest = 10 ** getDecimals(to);
  return Math.round((amount / fromRate) * toRate * smallest) / smallest;
}
