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
import { getOutfitIds, getPieces, getUpperPiece, type Outfit, type Scored } from './outfit.ts';
import { getLikedValue } from './piece-value.ts';
import { scoreOutfit } from './score.ts';

const getShoesFor = (items: Item[], own: Item[]): (Item | undefined)[] =>
  own.length || items.some(item => isShoe(item) && !item.home) ? own : [undefined];

function getOutersFor(candidates: Item[], context: OutfitContext, lock: Lock): (Item | null)[] {
  if (lock.outer !== undefined) {
    return candidates.length ? candidates : [null];
  }
  if (context.temp >= 20) {
    return [null];
  }

  return context.temp < 10 && candidates.length ? candidates : [null, ...candidates];
}

function getMidsFor(candidates: Item[], context: OutfitContext, lock: Lock): (Item | null)[] {
  if (lock.mid !== undefined) {
    return candidates.length ? candidates : [null];
  }

  const isTooWarm = context.temp >= 21 && getWantedStyle(context).f < 4;
  return isTooWarm ? [null] : [null, ...candidates];
}

function getChoicesFor(
  items: Item[],
  candidates: Candidates,
  context: OutfitContext,
  lock: Lock,
): Choices {
  return {
    separates: lock.full ? [[], []] : [candidates.top, candidates.bottom],
    fulls: lock.top || lock.bottom ? [] : candidates.full,
    shoes: getShoesFor(items, candidates.shoes),
    mids: getMidsFor(candidates.mid, context, lock),
    outers: getOutersFor(candidates.outer, context, lock),
  };
}

interface Look {
  score: number;
  outfit: Outfit;
}

export function buildOutfits(
  items: Item[],
  context: OutfitContext,
  { usable = () => true, lock = {}, n = 6, ban }: OutfitOptions = {},
): Scored[] {
  const candidates = getCandidates(items, context, usable, lock);
  const looks = new Map<Item | undefined, Map<Item | undefined, Look>>();
  const best: Look[] = [];
  let highest = -Infinity;

  forEachCombination(getChoicesFor(items, candidates, context, lock), outfit => {
    const upper = getUpperPiece(outfit);
    const known = looks.get(upper)?.get(outfit.bottom);
    if (known === undefined && ban?.(outfit)) {
      return;
    }
    if (lock.extra) {
      outfit.extra = lock.extra;
    }

    const value = scoreOutfit(outfit, context, n === 1 ? highest : known?.score);
    highest = Math.max(highest, value);

    if (known) {
      if (value > known.score) {
        known.score = value;
        known.outfit = outfit;
      }

      return;
    }

    const look = { score: value, outfit };
    best.push(look);
    looks.set(upper, (looks.get(upper) ?? new Map()).set(outfit.bottom, look));
  });

  const needsWarmExtra = lock.extra === undefined && context.temp < 7;

  return best
    .sort((one, other) => other.score - one.score)
    .slice(0, Math.max(1, n))
    .map(({ score: value, outfit }) => {
      const extra = needsWarmExtra ? getWarmExtraFor(outfit, candidates.extra, context) : undefined;
      if (extra) {
        outfit.extra = extra;
      }

      return { score: value, o: outfit, ids: getOutfitIds(outfit) };
    });
}

function getWarmExtraFor(outfit: Outfit, extras: Item[], context: OutfitContext): Item | undefined {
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
