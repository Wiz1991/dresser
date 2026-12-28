// An outfit: one piece for each place on the body.
import { getSlot, SLOTS } from '../clothes/kinds.ts';
import { capitalise, getShortName } from '../clothes/names.ts';
import { DAY } from '../time.ts';
import type { Item, Outing, Slot, State, Wearing } from '../types.ts';

export type Outfit = Partial<Record<Slot, Item>>;
export interface Scored {
  score: number;
  o: Outfit;
  ids: string[];
}

export const getPieces = (outfit: Outfit) =>
  SLOTS.map(place => outfit[place]).filter((item): item is Item => !!item);
export const getOutfitIds = (outfit: Outfit) => getPieces(outfit).map(item => item.id);
/** The piece on the upper body that one sees when the coat is off. */
export const getUpperPiece = (outfit: Outfit) => outfit.mid ?? outfit.full ?? outfit.top;
/** What one sees of an outfit first. Two with the same look count as the same outfit. */
export const getLookKey = (outfit: Outfit) => [getUpperPiece(outfit)?.id, outfit.bottom?.id].join();
export const createOutfit = (items: Item[]): Outfit =>
  Object.fromEntries(items.map(item => [getSlot(item), item]));
/** The same from ids. What is no longer there is left out. */
export const createOutfitFromIds = (ids: string[], items: Item[]): Outfit =>
  createOutfit(
    ids.map(id => items.find(item => item.id === id)).filter((item): item is Item => !!item),
  );

/** Whether a piece comes off when another goes on: one of the same place, or a dress for a top and trousers and the other way round. A scarf and a beanie go together, two scarves do not. */
export function mustComeOff(worn: Item, added: Item): boolean {
  const [from, to] = [getSlot(worn), getSlot(added)];
  if (from === to) {
    return from !== 'extra' || worn.type === added.type;
  }
  const isHalf = (place: Slot) => place === 'top' || place === 'bottom';
  return (from === 'full' && isHalf(to)) || (to === 'full' && isHalf(from));
}

/** The pieces that are on, with `next` in the place of `current`. Without `next` it only comes off, without `current` one is added. */
export function exchangePiece(
  worn: Item[],
  current: Item | undefined,
  next: Item | undefined,
): Item[] {
  const at = worn.findIndex(item => item.id === current?.id);
  const isKept = (item: Item) =>
    item.id !== current?.id && item.id !== next?.id && !(next && mustComeOff(item, next));
  const before = worn.slice(0, at < 0 ? undefined : at).filter(isKept);
  const after = at < 0 ? [] : worn.slice(at + 1).filter(isKept);
  return [...before, ...(next ? [next] : []), ...after];
}

export const toWearing = (day: Outing[]): Wearing | null => {
  const outing = day.findLast(one => !one.end && !one.home);
  return outing
    ? {
        ids: outing.ids,
        since: outing.at,
        occ: outing.occ,
        ...(outing.planId && { planId: outing.planId }),
      }
    : null;
};

/** Passed over on two days of the last 30: not offered until 30 days after the last time. */
export const getRestingOutfits = (state: Pick<State, 'skips' | 'now'>) => {
  const passedOver = new Set(
    Object.entries(state.skips ?? {})
      .filter(([, times]) => {
        const [previous, last] = times.slice(-2);
        return last !== undefined && last - previous < 30 * DAY && state.now - last < 30 * DAY;
      })
      .map(([seen]) => seen),
  );
  return (outfit: Outfit) => passedOver.has(getLookKey(outfit));
};

export const getOutfitName = (outfit: Outfit) => {
  const main = getUpperPiece(outfit);
  if (!main) {
    return 'Outfit';
  }
  const second = outfit.bottom ?? outfit.outer;
  return capitalise(getShortName(main)) + (second ? ` with ${getShortName(second)}` : '');
};
