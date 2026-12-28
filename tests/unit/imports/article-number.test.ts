// The number on a label against the one in a web address.
import { expect, it } from 'vitest';
import { getCodeFromUrl } from '../../../server/features/imports/product/product-address.ts';
import { getArticle } from '../../../server/features/imports/product-finder/article-number.ts';

it.each([
  ['5755/403/717', 'https://www.zara.com/pl/pl/sweter-p05755403.html'],
  ['7208/830/040', 'https://www.zara.com/pl/pl/trzewiki-p17208830.html'],
  ['341-450531', 'https://www.uniqlo.com/pl/en/products/E450531-000/00'],
])('%s is the article at %s', (number, address) => {
  expect(getArticle(number)).toBe(getCodeFromUrl(address));
});
it('leaves a number of no known shape alone', () => {
  expect(getArticle('12')).toBeUndefined();
});
