// What one garment brings to any outfit for a question.

import { getWarmth, isChunky, isPatterned } from '../clothes/cloth.ts';
import { isNeutral } from '../clothes/colour.ts';
import { getVisibleColours } from '../clothes/colour-harmony.ts';
import { getDressiness, getSlot } from '../clothes/kinds.ts';
import { isWorn } from '../laundry/availability.ts';
import { getSuitability } from '../stylist/suitability.ts';
import { DAY } from '../time.ts';
import type { Item } from '../types.ts';
import { getWantedStyle, type OutfitContext } from './context.ts';

/** How well it matches the style: 0 at best. */
export function getDressinessValue(item: Item, context: OutfitContext) {
  const requested = getWantedStyle(context);
  const above = getDressiness(item) - requested.f;
  // a good coat goes over jeans, a rain jacket does not go over a suit
  const allowance = above > 0 && getSlot(item) === 'outer' && context.occ !== 'sporty' ? 0.6 : 0;
  const off = Math.max(0, Math.abs(above) - requested.tol - allowance);
  // somebody said it belongs here
  const weight = item.styles?.includes(context.occ) ? 0.3 : 1;
  return -(off * off * 2.2 + off * 0.8) * weight;
}

/** What was worn yesterday rests. What is on the pile goes before a clean piece. */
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
  const learned = Math.max(-1.2, Math.min(1.2, (context.likes?.[item.id] ?? 0) * 0.25));
  const isForDates = context.occ === 'smartcasual' && item.tags?.some(tag => /^dates?$/i.test(tag));
  return learned + (isForDates ? 0.55 : 0);
}

/** On a trip, what is in the suitcase already goes first, and a second coat or pair of shoes last. */
function luggageValue(item: Item, { packed, light }: OutfitContext) {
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
  /** Anything but an accessory. */
  isCore: boolean;
  isLoud: boolean;
  isColoured: boolean;
  isPatterned: boolean;
  isChunky: boolean;
  /** The last two weeks: how long ago it was worn, and with what. */
  worn: { daysAgo: number; ids: string[] }[];
}
export function getPieceValue(item: Item, context: OutfitContext): PieceValue {
  const isCore = getSlot(item) !== 'extra';
  // asked for it: nothing counts against wearing it twice
  const isWanted = !!context.again?.has(item.id);
  const freshness = isWanted ? 2.6 : getRecencyValue(item, context);
  return {
    value:
      (isCore ? getDressinessValue(item, context) + freshness : 0) +
      getLikedValue(item, context) +
      (context.person ? getSuitability(item, context.person) : 0) +
      luggageValue(item, context),
    warmth: getWarmth(item),
    dressiness: getDressiness(item),
    isCore,
    isLoud: !isNeutral(item.hex),
    isColoured: getVisibleColours(item).length > 0,
    isPatterned: isPatterned(item),
    isChunky: isChunky(item),
    worn: isWanted ? [] : lastWorn(item, context),
  };
}
function lastWorn(item: Item, context: OutfitContext) {
  const at = context.at ?? context.now;
  return (context.log ?? [])
    .filter(entry => entry.ids.includes(item.id))
    .map(entry => ({ daysAgo: (at - entry.at) / DAY, ids: entry.ids }))
    .filter(({ daysAgo }) => !(daysAgo < 0 || daysAgo > 14));
}

const known = new WeakMap<OutfitContext, Map<Item, PieceValue>>();
/** The values worked out so far. A question tries up to a hundred thousand combinations of a few dozen garments, so each garment is weighed once. */
export function getCachedValues(context: OutfitContext) {
  let values = known.get(context);
  if (!values) {
    values = new Map();
    known.set(context, values);
  }
  return values;
}
