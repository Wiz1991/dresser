import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { drawAll } from '../../../../../scripts/drawings/index.ts';

const pictures = join(import.meta.dirname, '../drawings');

test('every drawing has its picture', () => {
  const names = drawAll().map(({ name }) => `${name}.webp`);

  expect(readdirSync(pictures).sort()).toEqual(names.sort());
});
