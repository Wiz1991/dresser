import { describe, expect, it } from 'vitest';
import { cleanLines } from '../../../server/features/imports/clean-lines.ts';
import { toPrice } from '../../../server/features/imports/product/page-values.ts';
import { formatMoney } from '../../../web/src/lib/words.ts';

describe('the currency a receipt is said to be in', () => {
  it.each([
    ['€', 'EUR'],
    ['eur', 'EUR'],
    ['Euros', 'EUR'],
    ['zł', 'PLN'],
    ['HUF', 'HUF'],
    ['?', undefined],
  ])('%s becomes %s', (written, currency) => {
    const [line] = cleanLines([{ name: 'Linen shirt', qty: 1, price: 20, currency: written }]);

    expect(line.currency).toBe(currency);
  });
});

it('shows a price whose currency nobody knows', () => {
  expect(formatMoney(20, '€')).toBe('20 €');
  expect(formatMoney(20)).toBe('20');
});

it.each([
  [1_250_000, 1_250_000],
  [1e12, undefined],
])('a price of %d on a receipt becomes %s', (written, price) => {
  const [line] = cleanLines([{ name: 'Linen shirt', qty: 1, price: written, currency: 'JPY' }]);

  expect(line.price).toBe(price);
});

it.each(['1.250.000', '1250000', 1_250_000])('reads %s on a shop page', written => {
  expect(toPrice(written)).toBe(1_250_000);
});
