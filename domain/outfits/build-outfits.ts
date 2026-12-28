// The best outfits for a question, from what somebody owns.

import { isPatterned } from '../clothes/cloth.ts';
import { getClash } from '../clothes/colour-harmony.ts';
import { getDressiness, isShoe } from '../clothes/kinds.ts';
import type { Item } from '../types.ts';
import {
  type Candidates,
  type Choices,
  forEachCombination,
  getCandidates,
  type Lock,
  type OutfitOptions,
} from './candidates.ts';
import { getWantedStyle, type OutfitContext } from './context.ts';
import {
  getLookKey,
  getOutfitIds,
  getPieces,
  getUpperPiece,
  type Outfit,
  type Scored,
} from './outfit.ts';
import { getLikedValue } from './piece-value.ts';
import { scoreOutfit } from './score.ts';

/** Someone who has not added any shoes yet still gets outfits, just without them. */
const shoesFor = (items: Item[], own: Item[]): (Item | undefined)[] =>
  own.length || items.some(item => isShoe(item) && !item.home) ? own : [undefined];

function outersFor(candidates: Item[], context: OutfitContext, lock: Lock): (Item | null)[] {
  if (lock.outer !== undefined) {
    return candidates.length ? candidates : [null];
  }
  if (context.temp >= 20) {
    return [null];
  }
  return context.temp < 10 && candidates.length ? candidates : [null, ...candidates];
}
function midsFor(candidates: Item[], context: OutfitContext, lock: Lock): (Item | null)[] {
  if (lock.mid !== undefined) {
    return candidates.length ? candidates : [null];
  }
  const isTooWarm = context.temp >= 21 && getWantedStyle(context).f < 4;
  return isTooWarm ? [null] : [null, ...candidates];
}
function choicesFor(
  items: Item[],
  candidates: Candidates,
  context: OutfitContext,
  lock: Lock,
): Choices {
  return {
    separates: lock.full ? [[], []] : [candidates.top, candidates.bottom],
    fulls: lock.top || lock.bottom ? [] : candidates.full,
    shoes: shoesFor(items, candidates.shoes),
    mids: midsFor(candidates.mid, context, lock),
    outers: outersFor(candidates.outer, context, lock),
  };
}

/** Sensible combinations, best first, each visibly different from the ones before it. */
export function buildOutfits(
  items: Item[],
  context: OutfitContext,
  { usable = () => true, lock = {}, n = 6, ban }: OutfitOptions = {},
): Scored[] {
  const candidates = getCandidates(items, context, usable, lock);
  // the best of each visibly different combination; sorting them all would take longer than scoring them
  const best = new Map<string, { score: number; outfit: Outfit }>();
  forEachCombination(choicesFor(items, candidates, context, lock), outfit => {
    if (ban?.(outfit)) {
      return;
    }
    if (lock.extra) {
      outfit.extra = lock.extra;
    }
    const value = scoreOutfit(outfit, context);
    const seen = getLookKey(outfit);
    const known = best.get(seen);
    if (!known || value > known.score) {
      best.set(seen, { score: value, outfit });
    }
  });
  const needsWarmExtra = lock.extra === undefined && context.temp < 7;
  return [...best.values()]
    .sort((one, other) => other.score - one.score)
    .slice(0, Math.max(1, n))
    .map(({ score: value, outfit }) => {
      const extra = needsWarmExtra ? warmExtraFor(outfit, candidates.extra, context) : undefined;
      if (extra) {
        outfit.extra = extra;
      }
      return { score: value, o: outfit, ids: getOutfitIds(outfit) };
    });
}
/** The hat, scarf or gloves that go best with it. */
function warmExtraFor(outfit: Outfit, extras: Item[], context: OutfitContext): Item | undefined {
  const main = getUpperPiece(outfit);
  const getValue = (extra: Item) => {
    const isTwoPatterns = isPatterned(extra) && main && isPatterned(main);
    return (
      -Math.abs(getDressiness(extra) - getWantedStyle(context).f) -
      (isTwoPatterns ? 1 : 0) -
      Math.max(0, ...getPieces(outfit).map(piece => getClash(piece, extra))) +
      getLikedValue(extra, context)
    );
  };
  return extras
    .filter(extra => ['beanie', 'scarf', 'gloves'].includes(extra.type))
    .map(extra => ({ extra, value: getValue(extra) }))
    .sort((one, other) => other.value - one.value)[0]?.extra;
}
