import { getStatusAfterWearing } from '../clothes/cloth.ts';
import { getSlot } from '../clothes/kinds.ts';
import { getLocation } from '../laundry/availability.ts';
import { getStain, setStainTag } from '../laundry/stains.ts';
import { canBePacked } from '../planning/trip-rules.ts';
import { getWardrobeDay } from '../time.ts';
import type { Did, Item, ItemStatus, Outing } from '../types.ts';
import type { DayStore } from './day-store.ts';

const MOST_AGAIN = 20;
const NOT_IN_THE_WARDROBE: ItemStatus[] = ['basket', 'washing', 'away', 'repair'];

const ON_ITS_WAY = 5000;
export const isLater = (time: number, now: number) => time > now + ON_ITS_WAY;

export type Pieces = ReturnType<typeof getPieceIds>;

export function getPieceIds(store: DayStore) {
  const isFresh = (item: Item) => getLocation(item, store.now(), store.getSettings()).fresh;

  const settle = (item: Item): Item =>
    isFresh(item)
      ? {
          ...item,
          status: 'ready',
          wears: 0,
          washAt: undefined,
          load: undefined,
          tags: setStainTag(item.tags),
        }
      : item;

  const takeOffPackingLists = (itemId: string) => {
    for (const trip of store.getAll('trip')) {
      if ((trip.state ?? 'planned') === 'planned' && trip.packed.includes(itemId)) {
        store.save('trip', { ...trip, packed: trip.packed.filter(id => id !== itemId) });
      }
    }
  };

  const save = (item: Item) => {
    if (NOT_IN_THE_WARDROBE.includes(item.status)) {
      const before = store.get('item', item.id);

      if (before && canBePacked(before, store.now(), store.getSettings())) {
        takeOffPackingLists(item.id);
      }
    }

    return store.save('item', { ...item, updated: Math.max(item.updated ?? 0, store.now()) });
  };

  const isWashedSince = (item: Item) =>
    item.status === 'washing' && isLater(item.washAt ?? 0, store.now());
  const isWornSince = (item: Item) => isLater(item.last ?? 0, store.now());

  const isClean = (itemId: string) => {
    const item = store.get('item', itemId);
    return !!item && getLocation(item, store.now(), store.getSettings()).k === 'ready';
  };

  const setAgain = (itemId: string, isAgain: boolean) => {
    const again = store.getValue<string[]>('again') ?? [];

    if (isAgain !== again.includes(itemId)) {
      store.setValue(
        'again',
        isAgain ? [...again, itemId].slice(-MOST_AGAIN) : again.filter(other => other !== itemId),
      );
    }
  };

  const countWearing = (item: Item, at: number): Item => {
    const settled = settle(item);
    const neverWashed = getStatusAfterWearing(settled) === 'wardrobe';

    const isCounted =
      settled.last &&
      getWardrobeDay(settled.last) === getWardrobeDay(at) &&
      (settled.wears || neverWashed);
    if (isCounted) {
      return settled;
    }

    const wearsBefore = isFresh(settled) ? 0 : settled.wears || 0;

    return {
      ...settled,
      wears: neverWashed ? 0 : wearsBefore + 1,
      total: (settled.total || 0) + 1,
      last: Math.max(settled.last ?? 0, at),
    };
  };

  const putAway = (
    outing: Outing | null,
    itemId: string,
    chosen: Did | undefined,
    isTold = false,
  ) => {
    const found = store.get('item', itemId);
    if (!found) {
      return;
    }

    const isFirstAnswer = !!outing && !outing.did[itemId];
    const item = outing ? countWearing(found, outing.at) : settle(found);
    const did = chosen ?? (getStatusAfterWearing(item) === 'laundry' ? 'basket' : 'worn');
    const next: Item = { ...item, ...getCurrentPlace(did, store) };

    if (isTold && isFirstAnswer && !getStain(item)) {
      learnHabit(next, item, did);
    }

    save(next);
    setAgain(itemId, did === 'again');

    if (outing) {
      outing.did = { ...outing.did, [itemId]: did };
    }
  };

  const putAwayAsUsual = (outing: Outing, itemId: string) => {
    const item = store.get('item', itemId);
    if (!item) {
      return;
    }

    const { status } = settle(item);

    if (status === 'ready') {
      const staysOutOfTheWash =
        outing.home && getSlot(item) !== 'base' && getStatusAfterWearing(item) === 'laundry';

      putAway(outing, itemId, staysOutOfTheWash ? 'worn' : undefined);
      return;
    }

    save(countWearing(item, outing.at));
    const isInLaundry = status === 'basket' || status === 'washing';
    outing.did = { ...outing.did, [itemId]: isInLaundry ? status : 'worn' };
  };

  return {
    settle,
    save,
    isWashedSince,
    isWornSince,
    isClean,
    setAgain,
    countWearing,
    putAway,
    putAwayAsUsual,
  };
}

function getCurrentPlace(did: Did, store: DayStore): Partial<Item> {
  const isWashing = did === 'washing';

  return {
    status: did === 'basket' || isWashing ? did : 'ready',
    washAt: isWashing ? store.now() : undefined,
    washMin: undefined,
    load: isWashing ? store.newId('l') : undefined,
  };
}

function learnHabit(next: Item, item: Item, did: Did) {
  const against = getPreferenceSwing(item, did);
  const swing = item.swing ?? 0;
  next.swing = against && Math.sign(swing) === against ? swing + against : against;

  if (Math.abs(next.swing) >= 2) {
    next.after = against > 0 ? 'worn' : 'laundry';
    next.swing = 0;
  }

  if (!next.swing) {
    delete next.swing;
  }
}

function getPreferenceSwing(item: Item, did: Did): 1 | -1 | 0 {
  const usual = getStatusAfterWearing(item);
  const isWashed = did === 'basket' || did === 'washing';
  if (usual === 'laundry' && !isWashed) {
    return 1;
  }

  return usual === 'worn' && isWashed && item.wears === 1 ? -1 : 0;
}
