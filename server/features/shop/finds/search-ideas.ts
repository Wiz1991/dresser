import { createItem } from '../../../../domain/clothes/item-from.ts';
import { getSlot, isShoe } from '../../../../domain/clothes/kinds.ts';
import { getMostCommon } from '../../../../domain/most-common.ts';
import { buildOutfits } from '../../../../domain/outfits/build-outfits.ts';
import {
  findGaps,
  getOffSeasonPenalty,
  type Idea,
  isSimilar,
} from '../../../../domain/outfits/gaps.ts';
import { getLookPieceName } from '../../../../domain/outfits/match-look.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { getIdeasForWardrobe } from '../../../../domain/sample.ts';
import { getMainReasons, judgePiece } from '../../../../domain/stylist/judge.ts';
import { getPerson } from '../../../../domain/stylist/person.ts';
import { tailorIdea } from '../../../../domain/stylist/tailored.ts';
import { getTone } from '../../../../domain/stylist/tones.ts';
import { listOf } from '../../../../domain/text.ts';
import type { Advice, Item, SavedLook, Settings, Slot } from '../../../../domain/types.ts';
import { getItemName } from '../../planning/reminder-words.ts';
import { cleanSize } from '../../wardrobe/size-words.ts';

const LINES = 4;
const BASIC_PLACES: Slot[] = ['bottom', 'top', 'shoes', 'mid'];
const WORN_OFTEN = 5;
const MARK = /^(replace|replace soon|buy again|buy another|wanted|look for)$/i;

export interface Want {
  item: Item;
  size?: string;
  why: string;
  gap?: string;
  replaces?: string;
  isLikeOwn?: boolean;
  outfits?: number;
  reasons: string[];
  with: string[];
}

const getMostCommonSize = (items: Item[]) =>
  getMostCommon(
    items.filter(item => item.size && item.src.size !== 'guess').map(item => cleanSize(item.size)),
  );

export function getSizeFor(
  items: Item[],
  sizes: Settings['sizes'],
  requested: Pick<Item, 'type'>,
): string | undefined {
  const place = getSlot(requested);
  const setFor = (name: string) =>
    Object.entries(sizes).find(([key, size]) => size && key.toLowerCase() === name)?.[1];

  const known =
    setFor(requested.type) ??
    setFor(place) ??
    getMostCommonSize(items.filter(item => item.type === requested.type));
  if (known || place === 'extra') {
    return known;
  }

  return getMostCommonSize(
    items.filter(item => getSlot(item) === place && isShoe(item) === (place === 'shoes')),
  );
}

const isMarked = (item: Item) => item.tags?.some(tag => MARK.test(tag));

function getReplacementFor(item: Item, items: Item[], settings: Settings): Want {
  const isWornOut = item.tags.some(tag => /^replace/i.test(tag));

  return {
    item: { ...item, id: `again-${item.id}` },
    size: item.size ? cleanSize(item.size) : getSizeFor(items, settings.sizes, item),
    why: `${isWornOut ? 'To replace' : 'Another one like'} your ${getItemName(item)}.`,
    replaces: item.id,
    isLikeOwn: true,
    reasons: [],
    with: [],
  };
}

function getMoreOfMostWorn(items: Item[], settings: Settings): Want | undefined {
  const own = items
    .filter(item => !item.home && !item.sport && !['base', 'extra'].includes(getSlot(item)))
    .sort((a, b) => (b.total || 0) - (a.total || 0));
  const favourite = own[0];
  if (!favourite || (favourite.total || 0) < WORN_OFTEN) {
    return undefined;
  }

  const who = getPerson(items, settings);

  const inColourOf = (donor: Item): Item => ({
    ...favourite,
    id: `more-${favourite.id}`,
    brand: '',
    colour: donor.colour,
    hex: donor.hex,
    photos: {},
    tags: [],
  });

  const item = own
    .filter(donor => getTone(donor.hex) !== getTone(favourite.hex))
    .map(inColourOf)
    .find(idea => !own.some(piece => isSimilar(piece, idea)) && !judgePiece(idea, who).no);

  return (
    item && {
      item,
      size: getSizeFor(items, settings.sizes, item),
      why: `Like your ${getItemName(favourite)}, which you wear most.`,
      isLikeOwn: true,
      reasons: [],
      with: [],
    }
  );
}

function getWornWith(idea: Idea, items: Item[], settings: Settings): Item[] {
  const own = items.filter(item => !item.home && !item.sport);

  const best =
    idea.with ??
    buildOutfits(
      [...own, idea.item],
      { ...idea.best, now: Date.now(), person: getPerson(items, settings) },
      { n: 1, lock: { [getSlot(idea.item)]: idea.item } },
    )[0];

  const ownIds = new Set(own.map(item => item.id));

  return best
    ? getPieces(best.o).filter(item => ownIds.has(item.id) && getSlot(item) !== 'extra')
    : [];
}

function getWantFromIdea(idea: Idea, items: Item[], settings: Settings, advice?: Advice): Want {
  const companions = getWornWith(idea, items, settings);
  const advised = advice?.why[idea.key];

  return {
    item: idea.item,
    size: getSizeFor(items, settings.sizes, idea.item),
    why: companions.length
      ? `Goes with your ${listOf(companions.slice(0, 3).map(getItemName))}.`
      : `Makes ${idea.total} new outfits with what you own.`,
    gap: idea.key,
    outfits: idea.total,
    reasons: [...(advised ? [advised] : []), ...idea.why],
    with: companions.map(item => item.id),
  };
}

function getWantFromLook(
  key: string,
  looks: SavedLook[],
  items: Item[],
  settings: Settings,
): Want[] {
  const look = looks.find(({ id }) => key.startsWith(`look-${id}-`));
  const piece = look?.pieces.find(({ type }) => key === `look-${look.id}-${type}`);
  if (!piece) {
    return [];
  }

  const { cut, ...seen } = piece;

  const item = createItem({
    ...seen,
    id: key,
    name: getLookPieceName({ ...piece, colour: cut ?? '' }),
  });

  return [
    {
      item,
      size: getSizeFor(items, settings.sizes, item),
      why: 'For a look you saved.',
      gap: key,
      outfits: 0,
      reasons: ['From a look you saved'],
      with: [],
    },
  ];
}

function getBasics(
  candidates: Item[],
  items: Item[],
  settings: Settings,
  { turn = 0, feels }: LookOptions,
): Want[] {
  const who = getPerson(items, settings);

  const suitable = candidates
    .map(item => tailorIdea(item, who))
    .filter(item => !items.some(own => isSimilar(own, item)) && !judgePiece(item, who).no)
    .sort((a, b) => getOffSeasonPenalty(a, feels) - getOffSeasonPenalty(b, feels));

  const countOwn = (place: Slot) => items.filter(item => getSlot(item) === place).length;
  const places = [...BASIC_PLACES].sort((a, b) => countOwn(a) - countOwn(b));

  return places.flatMap(place => {
    const choices = suitable.filter(item => getSlot(item) === place);
    const item = choices[turn % choices.length];
    if (!item) {
      return [];
    }

    return {
      item,
      size: getSizeFor(items, settings.sizes, item),
      why: 'A basic to build outfits with.',
      outfits: 0,
      reasons: getMainReasons(judgePiece(item, who)),
      with: [],
    };
  });
}

function getIdeasInTurn(ideas: Idea[], turn: number): Idea[] {
  const others = ideas.slice(2, 12);
  const start = others.length ? (turn * 2) % others.length : 0;
  return [...ideas.slice(0, 2), ...others.slice(start), ...others.slice(0, start)];
}

interface LookOptions {
  turn?: number;
  feels?: number;
  only?: string;
  looks?: SavedLook[];
  advice?: Advice;
}

export function whatToLookFor(
  items: Item[],
  settings: Settings,
  { turn = 0, feels, only, looks = [], advice }: LookOptions = {},
): Want[] {
  if (only?.startsWith('look-')) {
    return getWantFromLook(only, looks, items, settings);
  }

  const toReplace = items
    .filter(item => isMarked(item) && (!only || only === `again-${item.id}`))
    .slice(0, 3)
    .map(item => getReplacementFor(item, items, settings));

  const candidates = getIdeasForWardrobe({ items, settings, advice });
  const ideas = findGaps({ items, settings }, candidates).ideas.sort(
    (a, b) => getOffSeasonPenalty(a.item, feels) - getOffSeasonPenalty(b.item, feels),
  );

  const toWant = (idea: Idea) => getWantFromIdea(idea, items, settings, advice);

  if (only) {
    return [...toReplace, ...ideas.filter(idea => idea.key === only).map(toWant)].slice(0, 1);
  }

  const [first, second, ...others] = getIdeasInTurn(ideas, turn);
  const more = getMoreOfMostWorn(items, settings);
  const missing = [first, second].filter(idea => idea !== undefined);

  const wants = [
    ...toReplace,
    ...missing.map(toWant),
    ...(more ? [more] : []),
    ...others.slice(0, LINES).map(toWant),
  ];

  const covered = new Set(wants.map(want => getSlot(want.item)));

  const basics = getBasics(candidates, items, settings, { turn, feels }).filter(
    want => wants.length < LINES && !covered.has(getSlot(want.item)),
  );

  return [...wants, ...basics].slice(0, LINES);
}
