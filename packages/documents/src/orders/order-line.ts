import { findColour, getColourHex } from '@komoda/domain/words/colour-words.ts';
import { findType } from '@komoda/domain/words/kind-words.ts';
import { findPrices } from '@komoda/domain/words/price-words.ts';
import { cleanSize, findSize, isSize } from '@komoda/domain/words/size-words.ts';
import { cleanColourName } from '../product-pages/names.ts';
import { chooseName, splitProductName } from './order-name.ts';
import type { Line } from './order-types.ts';
import { CODE, getLabelKind, LABEL, TOTAL } from './order-words.ts';

const MOST_OF_ONE = 20;

interface Reading {
  line: Line;
  names: string[];
  prices: { price: number; currency?: string }[];
  isTotal: boolean;
}

export function readLines(raw: string[], strict = true): Line | null {
  const lines = raw
    .flatMap(text => text.split(/\s*[|·•]\s*|\t+/))
    .map(text => text.replace(/\s+/g, ' ').trim())
    .filter(text => text && text.length < 200);

  const reading: Reading = { line: { name: '', qty: 1 }, names: [], prices: [], isTotal: false };

  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];

    if (TOTAL.test(text)) {
      if (reading.names.length && !/^total\s*:?\s*$/i.test(text)) {
        break;
      }

      continue;
    }

    const label = LABEL.exec(text);

    if (label && isUsedAsLabel(text, label[1], label[2])) {
      let value = label[2].replace(/^[:/\s]+/, '').trim();
      if (!value && i + 1 < lines.length && !LABEL.test(lines[i + 1])) {
        value = lines[++i];
      }
      if (value) {
        readLabelled(reading, text, label[1], value);
      }

      continue;
    }

    if (readTillCode(reading, text)) {
      continue;
    }

    const withoutCount = readCountBehindName(reading, text);

    if (withoutCount !== null) {
      lines[i--] = withoutCount;
      continue;
    }

    readUnlabelled(reading, text);
  }

  const name = chooseName(reading.names, strict);
  if (!name) {
    return null;
  }

  reading.line.name = name;
  splitProductName(reading.line);
  const colour = reading.line.colour ?? findColour(reading.line.name);
  if (colour) {
    reading.line.colour = colour;
  }

  setPrice(reading, raw);
  return reading.line;
}

function isUsedAsLabel(text: string, label: string, value: string) {
  const hasMark = /[:.#]/.test(text.slice(label.length, label.length + 2));
  return hasMark || !value || getLabelKind(label) !== 'size' || isSize(value);
}

function readLabelled(reading: Reading, text: string, label: string, value: string) {
  const { line, prices } = reading;

  if (/^(?:colou?r|farbe|couleur|kolor)\s*[/&]\s*(?:size|größe|taille|rozmiar)/i.test(text)) {
    readColourAndSize(line, text);
    return;
  }

  switch (getLabelKind(label)) {
    case 'colour':
      readColour(line, value);
      break;
    case 'size': {
      const size = getLabelledSize(value);
      if (size) {
        line.size ??= size;
      }

      break;
    }
    case 'quantity': {
      const count = parseInt(value);
      if (count > 0 && count <= MOST_OF_ONE) {
        line.qty = count;
      }

      prices.push(...findPrices(value));
      break;
    }
    case 'price':
      prices.push(...findPrices(value));
      break;
    case 'brand':
      line.brand ??= value.slice(0, 60);
      break;
    case 'code':
      if (/\d{4}/.test(value)) {
        line.code ??= value.split(' ')[0].slice(0, 40);
      }
  }
}

function readColourAndSize(line: Line, text: string) {
  const [colour, size] = text.replace(/^[^:]*:\s*/, '').split(/\s*[/,]\s*/);
  if (colour) {
    line.colour ??= cleanColourName(colour);
  }
  if (size && isSize(size)) {
    line.size ??= cleanSize(size);
  }
}

function readColour(line: Line, value: string) {
  const [colour, ...rest] = value.split(/\s*,\s*|\s+(?=(?:size|größe|taille|rozmiar)\b)/i);
  line.colour ??= cleanColourName(colour);

  const size = rest
    .map(part => findSize(part) ?? (isSize(part) ? cleanSize(part) : null))
    .find(Boolean);
  if (size) {
    line.size ??= size;
  }
}

function getLabelledSize(value: string) {
  const size = findSize('size ' + value);
  if (size !== null) {
    return size;
  }
  if (isSize(value)) {
    return cleanSize(value);
  }

  return value.length < 14 ? value : undefined;
}

function readTillCode({ line }: Reading, text: string) {
  const till = /^(?:\d\s)?(\d{4}\/\d{3})(?:[\s/]+(\d{3}))?(?:\s+(\S{1,5}))?$/.exec(text);
  if (!till) {
    return false;
  }

  const [, article, colour, size] = till;
  line.code ??= [article, colour].filter(Boolean).join('/');

  if (size && isSize(size)) {
    line.size ??= cleanSize(size);
  }

  return true;
}

function readCountBehindName(reading: Reading, text: string) {
  const match =
    /^(.*\p{L}.*?)\s+(\d{1,2})\s?[x×]\s?(?=[£€$]?\s?\d+[.,]\d{2})(.*)$/iu.exec(text) ??
    /^(.*\p{L}.*?)\s+[x×]\s?(\d{1,2})()$/iu.exec(text);
  if (!match) {
    return null;
  }

  const [, before, count, after] = match;
  if (+count < 1 || +count > MOST_OF_ONE) {
    return null;
  }

  reading.line.qty = +count;

  if (!after) {
    reading.isTotal = true;
  }

  const each = /\d+[.,]\d{2}/.exec(after)?.[0];

  if (each) {
    reading.prices.push({
      price: +each.replace(',', '.'),
      currency: findPrices(text)[0]?.currency,
    });
  }

  return before;
}

function readUnlabelled(reading: Reading, text: string) {
  const { line, names } = reading;
  const countFirst =
    /^(\d{1,2})\s*(?:x|×|stk\.?|pcs?\.?|szt\.?)\s*(.*)$/i.exec(text) ??
    /^(?:x|×)\s*(\d{1,2})()$/i.exec(text);
  if (countFirst) {
    line.qty = countOf(countFirst[1]);
  }

  const rest = readPrices(reading, countFirst ? countFirst[2] : text);
  if (!rest || (rest.length < 2 && !isSize(rest))) {
    return;
  }

  if (CODE.test(rest)) {
    line.code ??= rest;
    return;
  }

  if (/^\d{1,2}$/.test(rest) && +rest < 26) {
    if (names.length && !countFirst && +rest > 3 && !line.size) {
      line.size = rest;
    }

    return;
  }

  if (isSize(rest)) {
    line.size ??= cleanSize(rest);
    return;
  }

  if (readList(line, rest)) {
    return;
  }

  if (getColourHex(rest) && !findType(rest) && rest.length < 32) {
    line.colour ??= cleanColourName(rest.replace(/\s+\d{3}$/, ''));
    return;
  }

  const size = findSize(rest);

  if (size && !findType(rest)) {
    line.size ??= size;
    return;
  }

  if (cannotBeName(rest)) {
    return;
  }

  names.push(rest);

  if (size) {
    line.size ??= size;
  }
}

const countOf = (digits: string) => Math.min(MOST_OF_ONE, +digits || 1);

function readPrices(reading: Reading, text: string) {
  const withClearMinus = text.replace(/[-–−]\s?(?=[£€$]?\s?\d)/g, dash =>
    /\d$/.test(text.slice(0, text.indexOf(dash)).trim()) ? dash : '− ',
  );
  const money = findPrices(withClearMinus);
  if (money.length && !/[-–−]\s?[£€$]?\s?\d/.test(text)) {
    reading.prices.push(...money);
  }

  return money
    .reduce((left, amount) => left.replace(amount.text, ' '), text.replace(/\u00a0/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;–-]+|[\s,:;–-]+$/g, '')
    .trim();
}

function readList(line: Line, text: string) {
  const parts = text.split(/\s*[,/]\s*/).filter(part => {
    const quantity = /^(?:qty|quantity|menge|anzahl|qté|ilość)\s*:?\s*(\d{1,2})$/i.exec(part);
    if (quantity) {
      line.qty = countOf(quantity[1]);
    }

    return !quantity;
  });

  const isColour = (part: string) => !!getColourHex(part) && !findType(part);

  const isList =
    parts.length > 1 &&
    parts.length < 4 &&
    parts.some(isSize) &&
    parts.every(part => isSize(part) || isColour(part) || CODE.test(part));
  if (!isList) {
    return false;
  }

  for (const part of parts) {
    if (isSize(part)) {
      line.size ??= cleanSize(part);
    } else if (CODE.test(part)) {
      line.code ??= part;
    } else {
      line.colour ??= cleanColourName(part);
    }
  }

  return true;
}

const cannotBeName = (text: string) =>
  /^(?:in stock|free|gratis|view|track|return|details|item|items|article|artikel|product|description|new|sale|men|women|unisex|dostępny|zwrot|szczegóły|produkt|nowość|https?:.*|.*@.*\..*)$/i.test(
    text,
  ) ||
  !/\p{L}{3}/u.test(text) ||
  text.length > 110;

function setPrice({ line, prices, isTotal }: Reading, raw: string[]) {
  if (!prices.length) {
    return;
  }

  line.price = Math.min(...prices.map(({ price }) => price));
  const isForAll = isTotal || raw.some(text => /total|summe/i.test(text));
  if (line.qty > 1 && prices.length === 1 && isForAll) {
    line.price = +(line.price / line.qty).toFixed(2);
  }

  line.currency = prices.find(({ currency }) => currency)?.currency;
}
