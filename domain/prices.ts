import type { Rates } from './types.ts';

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
