import { cleanLines } from '@komoda/documents/orders/clean-lines.ts';
import { fromText } from '@komoda/documents/orders/order-text.ts';
import { type Line } from '@komoda/documents/orders/order-types.ts';
import { findPrices } from '@komoda/domain/words/price-words.ts';

const BARE_PRICE = /(?<![\d.,/])(\d{1,4}[.,]\d{2})\s*[A-Z*]{0,2}\s*$/;

export function parseReceiptLines(text: string, usualCurrency: string, shop = ''): Line[] {
  const currency = findPrices(text)[0]?.currency ?? usualCurrency;

  const withCurrencies = text
    .replace(/[^\S\n]{4,}/g, blanks => (blanks.includes('\t') ? '\t' : '   '))
    .split('\n')
    .map(line => (findPrices(line).length ? line : line.replace(BARE_PRICE, `$1 ${currency}`)))
    .join('\n');

  return cleanLines(fromText(withCurrencies), shop);
}
