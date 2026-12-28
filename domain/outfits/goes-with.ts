import { getSlot } from '../clothes/kinds.ts';
import { OCCASION_INFO } from '../clothes/occasions.ts';
import { getLocation } from '../laundry/availability.ts';
import { getOutfitContext } from '../planning/weather.ts';
import type { Item, Occasion, Slot, State } from '../types.ts';
import { buildOutfits } from './build-outfits.ts';
import type { OutfitContext } from './context.ts';
import { getPieces, getUpperPiece, type Outfit } from './outfit.ts';
import { getStyles } from './style-match.ts';

export interface Match {
  outfit: Outfit;
  ids: string[];
  style: Occasion;
  timesWorn: number;
  inLaundry: string[];
}

const MOST_WORN = 2;
const SHOWN_BEFORE = 0.9;
const CHOICES_PER_STYLE = 12;
const WORST_GAP = 3;
const CORE: Slot[] = ['mid', 'top', 'full', 'bottom', 'shoes'];

const isInLaundry = (item: Item, state: State) => {
  const place = getLocation(item, state.now, state.settings).k;
  return place === 'basket' || place === 'washing' || place === 'drying';
};

const describe = (outfit: Outfit, style: Occasion, timesWorn: number, state: State): Match => {
  const worn = getPieces(outfit);

  return {
    outfit,
    ids: worn.map(item => item.id),
    style,
    timesWorn,
    inLaundry: worn.filter(item => isInLaundry(item, state)).map(item => item.id),
  };
};

const lookKey = (outfit: Outfit) => CORE.map(place => outfit[place]?.id ?? '').join();

function getOutfitFrom(ids: string[], items: Map<string, Item>): Outfit | null {
  const outfit: Outfit = {};

  for (const id of ids) {
    const item = items.get(id);
    if (!item) {
      return null;
    }

    outfit[getSlot(item)] ??= item;
  }

  return outfit.full || (outfit.top && outfit.bottom) || (outfit.mid && outfit.bottom)
    ? outfit
    : null;
}

function getWornWith(state: State, item: Item, items: Map<string, Item>): Match[] {
  const looks = new Map<string, { outfit: Outfit; style: Occasion; times: number; last: number }>();

  for (const entry of state.log) {
    if (!entry.ids.includes(item.id) || entry.like === -1) {
      continue;
    }

    const outfit = getOutfitFrom(entry.ids, items);
    if (!outfit || outfit[getSlot(item)] !== item) {
      continue;
    }

    const key = lookKey(outfit);
    const known = looks.get(key);

    if (!known) {
      looks.set(key, { outfit, style: entry.occ, times: 1, last: entry.at });
      continue;
    }

    known.times++;

    if (entry.at > known.last) {
      Object.assign(known, { outfit, style: entry.occ, last: entry.at });
    }
  }

  return [...looks.values()]
    .sort((one, other) => other.times - one.times || other.last - one.last)
    .slice(0, MOST_WORN)
    .map(look => describe(look.outfit, look.style, look.times, state));
}

function getWeatherFor(item: Item): number {
  if (getSlot(item) === 'outer' || ['beanie', 'scarf', 'gloves'].includes(item.type)) {
    return 8;
  }

  return ['shorts', 'sandal', 'swimwear'].includes(item.type) ? 24 : 16;
}

interface Choice {
  outfit: Outfit;
  style: Occasion;
  score: number;
}

function getNewChoices(state: State, item: Item, items: Item[]): Choice[] {
  const place = getSlot(item);

  return getStyles(item).flatMap(style => {
    const context: OutfitContext = {
      ...getOutfitContext(state, style),
      temp: getWeatherFor(item),
      rain: false,
      log: undefined,
    };

    const lock = {
      ...(place !== 'outer' && { outer: null }),
      ...(place !== 'extra' && { extra: null }),
      [place]: item,
    };

    return buildOutfits(items, context, { n: CHOICES_PER_STYLE, lock }).map(choice => ({
      outfit: choice.o,
      style,
      score: choice.score,
    }));
  });
}

function getNewWith(state: State, item: Item, items: Item[], had: Match[], limit: number): Match[] {
  const choices = getNewChoices(state, item, items);
  const best = Math.max(...choices.map(choice => choice.score));
  const isGood = (choice: Choice) => choice.score > best - WORST_GAP;
  const shown = new Map<string, number>();
  const styles = new Map<Occasion, number>();
  const looks = new Set<string>();

  const remember = (outfit: Outfit, style: Occasion) => {
    looks.add(lookKey(outfit));
    styles.set(style, (styles.get(style) ?? 0) + 1);

    for (const piece of getPieces(outfit)) {
      shown.set(piece.id, (shown.get(piece.id) ?? 0) + 1);
    }
  };

  for (const match of had) {
    remember(match.outfit, match.style);
  }

  const worth = ({ outfit, style, score }: Choice) => {
    const others = getPieces(outfit).filter(piece => piece !== item);
    const repeats = others.reduce((sum, piece) => sum + (shown.get(piece.id) ?? 0), 0);
    return score - (repeats + (styles.get(style) ?? 0)) * SHOWN_BEFORE;
  };

  const found: Match[] = [];
  let left = choices.filter(isGood);

  while (found.length < limit) {
    left = left.filter(choice => !looks.has(lookKey(choice.outfit)));

    if (!left.length) {
      break;
    }

    const next = left.reduce((top, choice) => (worth(choice) > worth(top) ? choice : top));
    found.push(describe(next.outfit, next.style, 0, state));
    remember(next.outfit, next.style);
  }

  return found;
}

export function getMatches(state: State, item: Item, limit = 4): Match[] {
  if (item.home || getSlot(item) === 'base') {
    return [];
  }

  const items = state.items.filter(other => other.status !== 'away' || other.id === item.id);
  const worn = getWornWith(state, item, new Map(items.map(other => [other.id, other])));
  return [...worn, ...getNewWith(state, item, items, worn, limit - worn.length)];
}

export const getMatchLabel = (match: Match) => {
  const names = [getUpperPiece(match.outfit), match.outfit.bottom, match.outfit.shoes]
    .filter((item): item is Item => !!item)
    .map(item => item.name);

  return `${names.join(', ')}, ${OCCASION_INFO[match.style].label.toLowerCase()}`;
};
