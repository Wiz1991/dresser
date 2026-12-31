import { findType, isNotClothing } from '@komoda/domain/words/kind-words.ts';
import { readLines } from './order-line.ts';
import type { Line } from './order-types.ts';
import { ALSO, LABEL, TOTAL } from './order-words.ts';

const MOST_LINES_OF_ONE = 10;

export const collapseWhitespace = (text: string) =>
  text
    .replace(/[^\S\n]{2,}/g, blanks => (blanks.includes('\t') ? '\t' : '  '))
    .replace(/(?:\n[^\S\n]?){4,}/g, '\n\n\n');

export const isEnough = (line: Line | null): line is Line =>
  !!line && !!line.name && (line.price !== undefined || !!line.size || !!line.code);

export function fromText(text: string): Line[] {
  const all = collapseWhitespace(text)
    .split('\n')
    .map(line => line.trim());
  const advertsAt = all.findIndex(line => ALSO.test(line));
  const lines = (advertsAt > 3 ? all.slice(0, advertsAt) : all).filter(
    line => !/^[-_=*.\s]{3,}$/.test(line),
  );
  const starts = [...lines.keys()].filter(i => startsProduct(lines[i]));

  return starts
    .map((start, i) => {
      const next = starts[i + 1] ?? lines.length;
      return readLines(lines.slice(start, Math.min(next, start + MOST_LINES_OF_ONE)));
    })
    .filter(isEnough)
    .filter(line => line.price !== undefined || line.code || (line.size && line.colour));
}

function startsProduct(line: string) {
  if (!line || TOTAL.test(line)) {
    return false;
  }

  const name = line.replace(/^\d{1,2}\s*[x×]\s*/i, '');

  const isGarment =
    findType(name) &&
    !LABEL.test(line) &&
    !/[.!?:]$/.test(line) &&
    line.length < 100 &&
    name.split(' ').length < 13;

  return isGarment || (isNotClothing(line) && line.length < 60);
}
