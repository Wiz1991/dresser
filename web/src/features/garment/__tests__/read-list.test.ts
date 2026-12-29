import { expect, test } from 'vitest';
import { readList } from '../read-list.ts';

test.each([
  ['work, summer', ['work', 'summer']],
  [' , ,', []],
  ['ski trip,', ['ski trip']],
  ['work,work, linen', ['work', 'linen']],
  ['a,b,c,d', ['a', 'b', 'c']],
  ['long-sleeved', ['long-sle']],
])('"%s" is a list of %j', (text, words) => {
  expect(readList(text, 3, 8)).toEqual(words);
});
