import { describe, expect, it } from 'vitest';
import { cleanLines } from '../../../server/features/imports/clean-lines.ts';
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
});
