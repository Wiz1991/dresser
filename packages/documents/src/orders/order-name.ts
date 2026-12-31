import { TYPES } from '@komoda/domain/clothes/kinds.ts';
import { getColourHex } from '@komoda/domain/words/colour-words.ts';
import { findType } from '@komoda/domain/words/kind-words.ts';
import { cleanSize, isSize } from '@komoda/domain/words/size-words.ts';
import { cleanColourName } from '../product-pages/names.ts';
import type { Line } from './order-types.ts';
import { CODE } from './order-words.ts';

export function chooseName(names: string[], strict: boolean) {
  const wordCount = (name: string) => name.split(' ').length;
  const garment = names.find(
    name => findType(name) && !/[.!?]$/.test(name) && wordCount(name) < 14,
  );
  if (garment || strict) {
    return garment;
  }

  return names.find(name => !/[.!?:]$/.test(name) && wordCount(name) < 9);
}

export function splitProductName(line: Line) {
  const beforeSize = /^(.*?)[\s,–-]+(?:size|größe|taille)\s*:?\s*\S+(?:\s\S+)?$/i.exec(
    line.name,
  )?.[1];
  if (beforeSize && findType(beforeSize)) {
    line.name = beforeSize;
  }

  const [, beforeCode, code] = /^(.*\S)\s+(\S+)$/.exec(line.name) ?? [];

  if (code && CODE.test(code) && findType(beforeCode)) {
    line.code ??= code;
    line.name = beforeCode;
  }

  takeListOffName(line);

  const [, beforeLast, last] = /^(.*\S)[\s,–-]+(\S+)$/.exec(line.name) ?? [];
  const type = beforeLast && findType(beforeLast);

  if (type && isSizeAfterName(last, TYPES[type].slot === 'shoes')) {
    line.size ??= cleanSize(last);
    line.name = beforeLast;
  }
}

function takeListOffName(line: Line) {
  const parts = line.name.split(/\s*,\s*/);
  if (parts.length < 2 || !findType(parts[0])) {
    return;
  }

  while (parts.length > 1) {
    const last = parts.at(-1)!;

    if (isSize(last)) {
      line.size ??= cleanSize(last);
    } else if (getColourHex(last) && !findType(last)) {
      line.colour ??= cleanColourName(last);
    } else {
      break;
    }

    parts.pop();
  }

  line.name = parts.join(', ');
}

const isSizeAfterName = (word: string, isShoes: boolean) =>
  /^(?:[2-5]?X{0,3}[SL]|M|S\/M|M\/L|L\/XL|W?\d{2}\s?[/xX]\s?L?\d{2}|\d{2}(?:R|L|S|in))$/.test(
    word,
  ) ||
  (!isShoes && /^(?:2[6-9]|[3-5]\d|6[0-2])$/.test(word));
