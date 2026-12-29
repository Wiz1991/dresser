import { getSlot } from '../clothes/kinds.ts';
import { createOutfit, getLookKey, mustComeOff } from '../outfits/outfit.ts';
import { isOnTrip } from '../planning/trip-rules.ts';
import { DAY, getWardrobeDay } from '../time.ts';
import type { Did, Outing } from '../types.ts';
import { type Item } from '../types.ts';
import type { DayStore } from './day-store.ts';
import { getOutings, type Outings, removeFromOutings } from './outings.ts';
import { getPieceIds, type Pieces } from './pieces.ts';

function getAtHome(store: DayStore, pieces: Pieces, outings: Outings) {
  const away = () => store.getAll('trip').some(trip => isOnTrip(trip, store.now()));

  const home = (ids?: string[], set = ids) => {
    if (!ids && away()) {
      return;
    }

    outings.closeUnlessOvertaken();

    if (ids) {
      for (const itemId of ids) {
        store.getOrFail('item', itemId);
      }

      store.setSettings({ homeSet: set! });
    }

    if (outings.isOvertaken(outings.today())) {
      return;
    }

    store.setValue('homeAt', store.now());
    const clothes = ids ?? store.getSettings().homeSet.filter(pieces.isClean);
    const today = outings.today();
    const earlier = today.findLast(outing => outing.home);

    if (earlier) {
      if (earlier.end || ids) {
        backInto(today, earlier, clothes);
      }
    } else if (clothes.length) {
      outings.start({ ids: clothes, occ: 'casual', home: true });
    } else {
      outings.finishAll(today);
      outings.saveToday(today);
    }
  };

  const backInto = (today: Outing[], earlier: Outing, clothes: string[]) => {
    outings.finishAll(today, earlier);
    delete earlier.end;

    if (clothes.length) {
      for (const itemId of earlier.ids) {
        if (!clothes.includes(itemId) && !earlier.did[itemId]) {
          pieces.putAwayAsUsual(earlier, itemId);
        }
      }

      earlier.ids = clothes;
      earlier.did = {};
      outings.putOn(today, earlier, clothes);
    }

    outings.saveToday(today);
  };

  const addHome = (itemId: string) => {
    const added = store.getOrFail('item', itemId);

    const stored = store.getSettings().homeSet.filter(otherId => {
      const other = store.get('item', otherId);

      return (
        !!other && otherId !== itemId && (getSlot(other) === 'base' || !mustComeOff(other, added))
      );
    });

    const on = outings.today().findLast(outing => outing.home && !outing.end);
    const stillOn = stored.filter(otherId => pieces.isClean(otherId) && !on?.did[otherId]);
    home([...stillOn, itemId], [...stored, itemId]);
  };

  const spareFor = (item: Item, worn: string[]): Item | undefined => {
    const rank = (other: Item) =>
      (other.home ? 0 : 4) +
      (other.type === item.type ? 0 : 2) +
      (other.wears ? 8 : 0) +
      (other.sport ? 1 : 0);

    return store
      .getAll('item')
      .map(pieces.settle)
      .filter(
        other =>
          other.id !== item.id &&
          !worn.includes(other.id) &&
          pieces.isClean(other.id) &&
          getSlot(other) === getSlot(item) &&
          (other.type === item.type || !!other.home),
      )
      .sort((a, b) => rank(a) - rank(b) || (a.last ?? 0) - (b.last ?? 0))[0];
  };

  const replaceAtHome = (today: Outing[], outing: Outing, itemId: string) => {
    const spare = spareFor(store.getOrFail('item', itemId), outing.ids);
    if (!spare) {
      return;
    }

    const swapIn = (ids: string[]) => ids.map(other => (other === itemId ? spare.id : other));
    outing.ids = swapIn(outing.ids);
    outing.did = removeFromOutings(outing.did, itemId);
    outings.putOn(today, outing, [spare.id]);
    store.setSettings({ homeSet: swapIn(store.getSettings().homeSet) });
  };

  return { away, home, addHome, replaceAtHome };
}

const REMEMBERED = 60 * DAY;

type Skips = Record<string, number[]>;

function getSkips(store: DayStore) {
  const all = () => store.getValue<Skips>('skips') ?? {};
  const saveAll = (skips: Skips) =>
    store.setValue('skips', Object.keys(skips).length ? skips : null);
  const getKey = (ids: string[]) =>
    getLookKey(createOutfit(ids.flatMap(itemId => store.get('item', itemId) ?? [])));

  const skip = (ids: string[], now = store.now()) => {
    const key = getKey(ids);
    const recent = Object.fromEntries(
      Object.entries(all()).filter(([, times]) => now - times.at(-1)! < REMEMBERED),
    );
    const times = recent[key] ?? [];
    if (key.length > 1 && !times.some(time => getWardrobeDay(time) === getWardrobeDay(now))) {
      saveAll({ ...recent, [key]: [...times, now].slice(-2) });
    }
  };

  const unskip = (ids: string[]) => {
    const { [getKey(ids)]: wasSkipped, ...others } = all();
    if (wasSkipped) {
      saveAll(others);
    }
  };

  const forgetItems = (deleted: Set<string>) => {
    const skips = Object.entries(all());
    const stored = skips.filter(([key]) => !key.split(',').some(itemId => deleted.has(itemId)));
    if (stored.length < skips.length) {
      saveAll(Object.fromEntries(stored));
    }
  };

  return { skip, unskip, forgetItems };
}

export const DID = ['again', 'worn', 'basket', 'washing'] as const;
const SAME_MOMENT = 2000;

export type Day = ReturnType<typeof getDay>;

export function getDay(store: DayStore) {
  const pieces = getPieceIds(store);
  const outings = getOutings(store, pieces);
  const atHome = getAtHome(store, pieces, outings);
  const skips = getSkips(store);
  const { today, saveToday, current, finish } = outings;

  const wear = (worn: Pick<Outing, 'ids' | 'occ' | 'planId' | 'passed'>) => {
    outings.closeUnlessOvertaken();

    if (outings.isOvertaken(today())) {
      outings.startEarlier(worn);
    } else {
      outings.start(worn);
      store.setValue('homeAt', null);
    }

    skips.unskip(worn.ids);
  };

  const change = (ids: string[]) => {
    const all = today();
    const outing = current(all);
    if (!outing || outings.isOvertaken(all)) {
      return false;
    }

    const added = ids.filter(itemId => !outing.ids.includes(itemId));
    const removed = outing.ids.filter(itemId => !ids.includes(itemId));
    outings.putOn(all, outing, added);
    outings.takeOff(all, outing, removed);
    const takenOff = removed.filter(itemId => !outing.did[itemId]);
    const passed = [...(outing.passed ?? []), ...takenOff].filter(itemId => !ids.includes(itemId));
    outing.passed = passed.length ? passed : undefined;
    outing.ids = ids;

    outing.did = Object.fromEntries(
      Object.entries(outing.did).filter(([itemId]) => ids.includes(itemId)),
    );

    saveToday(all);
    store.setValue('homeAt', null);
    return true;
  };

  const cancel = () => {
    const all = today();
    const cancelled = current(all);
    if (!cancelled || outings.isOvertaken(all)) {
      return;
    }

    outings.takeOff(all, cancelled, cancelled.ids);

    const before = all.findLast(
      outing =>
        outing !== cancelled &&
        !outing.home &&
        !!outing.end &&
        Math.abs(outing.end - cancelled.at) < SAME_MOMENT,
    );
    if (before) {
      delete before.end;
    }

    saveToday(all.filter(outing => outing !== cancelled));

    if (!before) {
      atHome.home();
    }
  };

  const outingWith = (all: Outing[], itemId: string, outingId?: string) =>
    all.find(outing => outing.id === outingId && outing.ids.includes(itemId)) ??
    all.findLast(outing => outing.ids.includes(itemId));

  const piece = (itemId: string, to: Did, outingId?: string) => {
    const item = store.getOrFail('item', itemId);
    if (pieces.isWashedSince(item)) {
      return;
    }

    const all = today();
    const outing = outingWith(all, itemId, outingId);

    if (!outing) {
      pieces.putAway(null, itemId, to, true);
      return;
    }

    pieces.putAway(outing, itemId, to, true);

    if (outing.home && !outing.end && (to === 'basket' || to === 'washing')) {
      atHome.replaceAtHome(all, outing, itemId);
    }

    const isAllOff =
      !outing.home &&
      !outing.end &&
      outing.ids.every(other => outing.did[other] || !store.get('item', other));
    if (isAllOff) {
      finish(outing);
    }

    saveToday(all);

    if (isAllOff && !current(all)) {
      atHome.home();
    }
  };

  const turn = () => {
    const all = today();
    const hasNothingToDo = all.length
      ? all.every(outings.isFromToday)
      : atHome.away() || !store.getSettings().homeSet.some(pieces.isClean);
    if (hasNothingToDo) {
      return;
    }

    store.change(() => {
      outings.closeYesterday();

      if (!today().length) {
        atHome.home();
      }
    });
  };

  const forget = (deleted: Set<string>) => {
    const isLeft = (itemId: string) => !deleted.has(itemId);
    removeFromSavedOutfits(store, isLeft);
    skips.forgetItems(deleted);
    const all = today();

    if (!all.every(outing => outing.ids.every(isLeft))) {
      const left = all.map(outing => ({ ...outing, ids: outing.ids.filter(isLeft) }));
      saveToday(left.filter(outing => outing.ids.length));
    }

    const { homeSet } = store.getSettings();
    if (!homeSet.every(isLeft)) {
      store.setSettings({ homeSet: homeSet.filter(isLeft) });
    }
  };

  return {
    ...pieces,
    ...outings,
    ...atHome,
    skip: skips.skip,
    wear,
    change,
    cancel,
    piece,
    turn,
    forget,
  };
}

function removeFromSavedOutfits(store: DayStore, isLeft: (itemId: string) => boolean) {
  for (const outfit of store.getAll('outfit')) {
    const ids = outfit.ids.filter(isLeft);

    if (ids.length < 2) {
      store.delete('outfit', outfit.id);
    } else if (ids.length < outfit.ids.length) {
      store.save('outfit', { ...outfit, ids });
    }
  }
}
