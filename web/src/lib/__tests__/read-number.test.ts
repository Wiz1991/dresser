import { expect, test } from 'vitest';
import { isNumber, readNumber, readPrice } from '../read-number.ts';

test.each([
  ['12', 12],
  ['12,5', 12.5],
  ['12.5', 12.5],
  ['12.', 12],
  ['.5', 0.5],
  ['1,299.00', 1299],
  ['1.299,00 zł', 1299],
  ['1 299,99', 1299.99],
  ['€1,299,000', 1_299_000],
  ['£39.90', 39.9],
  ['-3', undefined],
  ['', undefined],
  ['abc', undefined],
])('%s is %s', (text, number) => {
  expect(readNumber(text)).toBe(number);
});

test.each([
  ['1,299', 1299],
  ['1.299 zł', 1299],
  ['zł12.500', 12_500],
  ['1,299.00', 1299],
  ['0,125', 0.125],
  ['12,50', 12.5],
  ['1299', 1299],
])('the price %s is %s', (text, number) => {
  expect(readPrice(text)).toBe(number);
});

test('a length keeps its three decimals', () => {
  expect(readNumber('12.125')).toBe(12.125);
});

test.each([
  '12',
  '12.',
  '.5',
  '1 299,99',
  "1'299.50",
  '1,29,900',
  '€1,299,000',
  '1.299,00 zł',
  'CHF 12.50',
  '39 eur',
  '12,-',
  '+7',
  '180 cm',
])('%s is a number', text => {
  expect(isNumber(text)).toBe(true);
});

test.each(['-5', 'abc', '12 abc', '12abc3', '20-30', '1e3', "5'11", '1.2.3', '12 50', '.'])(
  '%s is not a number',
  text => {
    expect(isNumber(text)).toBe(false);
  },
);
