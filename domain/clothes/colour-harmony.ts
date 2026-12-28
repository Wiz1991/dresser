import type { Item } from '../types.ts';
import { getHsl, isNeutral } from './colour.ts';

const STRONG_SATURATION = 0.5;
const STRONG_LIGHTNESS = 0.36;
const SAME_FAMILY = 32;
const OPPOSITE = 150;

const isStrong = (hex: string) => {
  const { s, l } = getHsl(hex);
  return s >= STRONG_SATURATION && l >= STRONG_LIGHTNESS && l <= 0.8;
};

const getHueDistance = (one: string, other: string) => {
  const distance = Math.abs(getHsl(one).h - getHsl(other).h);
  return Math.min(distance, 360 - distance);
};

export function calculateClash(one: string, other: string): number {
  if (isNeutral(one) || isNeutral(other)) {
    return 0;
  }

  const distance = getHueDistance(one, other);
  const strongCount = Number(isStrong(one)) + Number(isStrong(other));

  if (distance < SAME_FAMILY) {
    return strongCount === 1 ? 0.35 : 0;
  }

  const weight = [0.15, 0.6, 1][strongCount];
  return distance > OPPOSITE ? weight * 0.6 : weight;
}

const coloursOf = new WeakMap<Item, string[]>();

export function getVisibleColours(item: Item): string[] {
  let colours = coloursOf.get(item);

  if (!colours) {
    const all = [item.hex, item.art?.color2, item.art?.accent];
    colours = [...new Set(all.filter((hex): hex is string => !!hex && !isNeutral(hex)))];
    coloursOf.set(item, colours);
  }

  return colours;
}

function getClashBetween(one: Item, other: Item): number {
  let worst = 0;

  for (const mine of getVisibleColours(one)) {
    for (const theirs of getVisibleColours(other)) {
      const isMain = mine === one.hex && theirs === other.hex;
      worst = Math.max(worst, calculateClash(mine, theirs) * (isMain ? 1 : 0.5));
    }
  }

  return worst;
}

const clashes = new WeakMap<Item, WeakMap<Item, number>>();

export function getClash(one: Item, other: Item): number {
  let known = clashes.get(one);
  if (!known) {
    clashes.set(one, (known = new WeakMap()));
  }

  let value = known.get(other);
  if (value === undefined) {
    known.set(other, (value = getClashBetween(one, other)));
  }

  return value;
}
