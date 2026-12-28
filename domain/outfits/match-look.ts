// A look from a picture, put together from clean clothes somebody owns. Rules only: the picture was read once before, so this costs nothing.
import { getSlot, getTypeInfo } from '../clothes/kinds.ts';
import { capitalise, getKindName } from '../clothes/names.ts';
import { getLocation } from '../laundry/availability.ts';
import { getOutfitContext } from '../planning/weather.ts';
import { getCut } from '../stylist/rules.ts';
import { getColourDistance } from '../stylist/tones.ts';
import type { GarmentType, Item, LookPiece, Occasion, SavedLook, State } from '../types.ts';
import { buildOutfits } from './build-outfits.ts';
import type { Lock } from './candidates.ts';
import { getPieces } from './outfit.ts';

/** One piece of the look, and the own one that takes its place. */
export interface LookMatch {
  wanted: LookPiece;
  /** Missing when nothing clean comes near it. */
  item?: Item;
  /** Near, but another kind or colour. */
  isStandIn?: boolean;
  /** An own piece that would be nearer and is not clean now. */
  inLaundry?: Item;
}
export interface WornLook {
  /** Everything to put on, from the coat down. */
  items: Item[];
  /** For each piece of the look. Accessories only when there is one for them. */
  matches: LookMatch[];
  /** Pieces the picture does not show and that an outfit needs. */
  added: Item[];
}

/* ---------- how near one garment comes to another ---------- */
const RELATED: GarmentType[][] = [
  ['shirt', 'polo'],
  ['tee', 'polo'],
  ['knit', 'cardigan'],
  ['knit', 'hoodie'],
  ['overshirt', 'cardigan'],
  ['coat', 'jacket'],
  ['jacket', 'shell'],
  ['jeans', 'chinos', 'trousers'],
  ['sweats', 'leggings'],
  ['dress', 'jumpsuit'],
  ['boot', 'loafer'],
  ['heel', 'loafer'],
  ['beanie', 'cap'],
];
const SAME_COLOUR = 8;
const OTHER_COLOUR = 45;
/** From here on it is the piece in the picture. */
const ALIKE = 0.85;
/** From here on it can stand in for it. */
const NEAR = 0.55;
/** So much nearer has a piece in the laundry to be before it is worth a word. */
const CLEARLY = 0.1;

function kinship(one: GarmentType, other: GarmentType): number {
  if (one === other) {
    return 1;
  }
  return RELATED.some(group => group.includes(one) && group.includes(other)) ? 0.75 : 0;
}

/** 1: could be the one in the picture. 0: something else. */
function likeness(requested: LookPiece, item: Item): number {
  const kind = getSlot(requested) === getSlot(item) ? kinship(requested.type, item.type) : 0;
  if (!kind) {
    return 0;
  }
  const distance = getColourDistance(requested.hex, item.hex);
  const colour = (OTHER_COLOUR - distance) / (OTHER_COLOUR - SAME_COLOUR);
  const cut = getCut(item);
  const isOtherCut = requested.cut && cut && requested.cut !== cut;
  return (
    kind *
    (0.35 +
      0.55 * Math.min(1, Math.max(0, colour)) +
      (requested.pattern === item.pattern ? 0.1 : 0) -
      (isOtherCut ? 0.05 : 0))
  );
}

/* ---------- which own piece for which ---------- */
/** The nearest pairs first, and no piece twice. */
function pairUp(look: SavedLook, items: Item[]): Map<LookPiece, { item: Item; value: number }> {
  const pairs = look.pieces
    .flatMap(requested =>
      items.map(item => ({ wanted: requested, item, value: likeness(requested, item) })),
    )
    .filter(({ value }) => value >= NEAR)
    .sort((one, other) => other.value - one.value);
  const found = new Map<LookPiece, { item: Item; value: number }>();
  const taken = new Set<Item>();
  for (const { wanted: requested, item, value } of pairs) {
    if (!found.has(requested) && !taken.has(item)) {
      found.set(requested, { item, value });
      taken.add(item);
    }
  }
  return found;
}

type Wardrobe = Pick<State, 'items' | 'now' | 'settings'>;
/** Clothes for going out, sorted by whether they can be put on now. */
function sortByPlace({ items, now, settings }: Wardrobe) {
  const ready: Item[] = [];
  const inLaundry: Item[] = [];
  for (const item of items.filter(one => !one.home)) {
    const { k } = getLocation(item, now, settings);
    if (k === 'ready') {
      ready.push(item);
    } else if (k !== 'away') {
      inLaundry.push(item);
    }
  }
  return { ready, inLaundry };
}

function matchPieces(look: SavedLook, ready: Item[], inLaundry: Item[]): LookMatch[] {
  const found = pairUp(look, ready);
  const washed = pairUp(look, inLaundry);
  return look.pieces
    .filter(requested => found.has(requested) || getSlot(requested) !== 'extra')
    .map(requested => {
      const own = found.get(requested);
      const nearer = washed.get(requested);
      const isWorthAWord = nearer && nearer.value > (own?.value ?? 0) + CLEARLY;
      return {
        wanted: requested,
        ...(own && { item: own.item }),
        ...(own && own.value < ALIKE && { isStandIn: true }),
        ...(isWorthAWord && { inLaundry: nearer.item }),
      };
    });
}

/** How many pieces of each look somebody can put on now. */
export function countReady(looks: SavedLook[], state: Wardrobe) {
  const { ready } = sortByPlace(state);
  return new Map(
    looks.map(look => {
      const matches = matchPieces(look, ready, []);
      return [look.id, { have: matches.filter(match => match.item).length, of: matches.length }];
    }),
  );
}

/* ---------- the whole outfit ---------- */
/** What the picture decides: the own pieces for it, and which layers it goes without. */
function lockFor(look: SavedLook, matches: LookMatch[]): Lock {
  const shows = (place: string) => look.pieces.some(piece => getSlot(piece) === place);
  const lock: Lock = {};
  if (!shows('mid')) {
    lock.mid = null;
  }
  if (!shows('full') && (shows('top') || shows('bottom'))) {
    lock.full = null;
  }
  for (const { item } of matches) {
    if (item) {
      lock[getSlot(item)] ??= item;
    }
  }
  return lock;
}

/** The look from clean clothes. What the picture does not show or nothing comes near is filled by the rules for every other outfit. */
export function matchLook(look: SavedLook, state: State): WornLook {
  const { ready, inLaundry } = sortByPlace(state);
  const matches = matchPieces(look, ready, inLaundry);
  const lock = lockFor(look, matches);
  const matched = matches.flatMap(({ item }) => item ?? []);
  const styles: Occasion[] = look.style === 'casual' ? ['casual'] : [look.style, 'casual'];
  let whole: Item[] = [];
  for (const style of styles) {
    const [best] = buildOutfits(ready, getOutfitContext(state, style), { lock, n: 1 });
    if (best) {
      whole = getPieces(best.o);
      break;
    }
  }
  const added = whole.filter(item => !matched.includes(item));
  return { items: [...new Set([...whole, ...matched])], matches, added };
}

/** "Washed black jeans", "Striped shirt" when its colour has no name. */
export function getLookPieceName({ type, colour, pattern }: LookPiece): string {
  const words = {
    plain: '',
    stripe: 'striped',
    check: 'checked',
    print: 'printed',
    colourblock: '',
  };
  const kind = getKindName({ type });
  const isSaid = colour.toLowerCase().includes(kind.toLowerCase());
  return capitalise(
    [colour.toLowerCase(), words[pattern], !isSaid && kind].filter(Boolean).join(' ') ||
      getTypeInfo({ type }).label,
  );
}
