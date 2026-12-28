import { getWarmth, isChunky, isPatterned } from '../clothes/cloth.ts';
import { isNeutral } from '../clothes/colour.ts';
import { getVisibleColours } from '../clothes/colour-harmony.ts';
import { getDressiness, getSlot } from '../clothes/kinds.ts';
import { isWorn } from '../laundry/availability.ts';
import { getSuitability } from '../stylist/suitability.ts';
import { DAY } from '../time.ts';
import type { Item } from '../types.ts';
import { getWantedStyle, type OutfitContext } from './context.ts';

const MOST_HABIT = 0.4;

export function getDressinessValue(item: Item, context: OutfitContext) {
  const requested = getWantedStyle(context);
  const above = getDressiness(item) - requested.f;
  const allowance = above > 0 && getSlot(item) === 'outer' && context.occ !== 'sporty' ? 0.6 : 0;
  const off = Math.max(0, Math.abs(above) - requested.tol - allowance);
  const weight = item.styles?.includes(context.occ) ? 0.3 : 1;
  return -(off * off * 2.2 + off * 0.8) * weight;
}

export function getRecencyValue(item: Item, context: OutfitContext) {
  const place = getSlot(item);
  const daysAgo = ((context.at ?? context.now) - (item.last ?? 0)) / DAY;

  if (place === 'outer') {
    return daysAgo < 1.5 ? -0.25 : 0;
  }
  if (place === 'shoes' || place === 'extra') {
    return 0;
  }
  if (daysAgo < 1.5) {
    return -0.7;
  }

  return !context.packed && isWorn(item, context.now) ? 0.6 : Math.min(0.45, daysAgo / 40);
}

export function getLikedValue(item: Item, context: OutfitContext) {
  const learned = Math.max(-1.6, Math.min(1.6, (context.likes?.[item.id] ?? 0) * 0.4));
  const isForDates = context.occ === 'smartcasual' && item.tags?.some(tag => /^dates?$/i.test(tag));
  return learned + (isForDates ? 0.55 : 0);
}

export function getHabitValue(item: Item, context: OutfitContext) {
  const times = (context.log ?? []).filter(
    entry => entry.at <= context.now && entry.occ === context.occ && entry.ids.includes(item.id),
  ).length;

  return (MOST_HABIT * times) / (times + 3);
}

function getLuggageValue(item: Item, { packed, light }: OutfitContext) {
  if (!packed) {
    return 0;
  }
  if (packed.has(item.id)) {
    return 0.8;
  }

  const place = getSlot(item);
  if (place === 'outer' || place === 'shoes') {
    return light ? -3.2 : -1.6;
  }

  return light && (place === 'mid' || place === 'bottom') ? -1.6 : 0;
}

export interface PieceValue {
  value: number;
  warmth: number;
  dressiness: number;
  isCore: boolean;
  isLoud: boolean;
  isColoured: boolean;
  isPatterned: boolean;
  isChunky: boolean;
  worn: { daysAgo: number; ids: string[] }[];
}

export function getPieceValue(item: Item, context: OutfitContext): PieceValue {
  const isCore = getSlot(item) !== 'extra';
  const isWanted = !!context.again?.has(item.id);
  const freshness = isWanted ? 2.6 : getRecencyValue(item, context);

  return {
    value:
      (isCore ? getDressinessValue(item, context) + freshness : 0) +
      getLikedValue(item, context) +
      getHabitValue(item, context) +
      (context.person ? getSuitability(item, context.person) : 0) +
      getLuggageValue(item, context),
    warmth: getWarmth(item),
    dressiness: getDressiness(item),
    isCore,
    isLoud: !isNeutral(item.hex),
    isColoured: getVisibleColours(item).length > 0,
    isPatterned: isPatterned(item),
    isChunky: isChunky(item),
    worn: isWanted ? [] : getLastWorn(item, context),
  };
}

function getLastWorn(item: Item, context: OutfitContext) {
  const at = context.at ?? context.now;

  return (context.log ?? [])
    .filter(entry => entry.ids.includes(item.id))
    .map(entry => ({ daysAgo: (at - entry.at) / DAY, ids: entry.ids }))
    .filter(({ daysAgo }) => !(daysAgo < 0 || daysAgo > 14));
}

const known = new WeakMap<OutfitContext, Map<Item, PieceValue>>();

export function getCachedValues(context: OutfitContext) {
  let values = known.get(context);

  if (!values) {
    values = new Map();
    known.set(context, values);
  }

  return values;
}
