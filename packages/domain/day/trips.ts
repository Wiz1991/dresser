import { getStatusAfterWearing } from '../clothes/cloth.ts';
import { canBePacked } from '../planning/trip-rules.ts';
import type { Item, Trip } from '../types.ts';
import type { Day } from './day.ts';
import type { DayStore } from './day-store.ts';
import { applyPatch, type Patch } from './patch.ts';

export interface TripPatch extends Patch<Trip> {
  ticks?: { ids: string[]; on: boolean };
}

function tickPacked(packed: string[], { ids, on: isPacked }: NonNullable<TripPatch['ticks']>) {
  return isPacked
    ? [...new Set([...packed, ...ids])]
    : packed.filter(packedId => !ids.includes(packedId));
}

export function changeTrip(store: DayStore, day: Day, tripId: string, change: TripPatch) {
  const trip = store.getOrFail('trip', tripId);
  const { ticks, ...fields } = change;
  const patch = ticks ? { ...fields, packed: tickPacked(trip.packed, ticks) } : fields;
  const next = applyPatch(trip, patch);
  const isAway = next.state === 'away';
  const isBack = patch.state === 'done' && trip.state === 'away';
  const packedBefore = trip.state === 'away' ? trip.packed : [];

  if (isAway && trip.state !== 'away') {
    day.endHome();
  }

  const packed = isAway
    ? next.packed.filter(id => packedBefore.includes(id) || pack(store, day, id))
    : next.packed;

  for (const item of stillPacked(store, packedBefore)) {
    const isListed = packed.includes(item.id);

    if (isBack && isListed) {
      day.save(getWornOnTrip(item, store.now()));
    } else if (!isAway || !isListed) {
      day.save({ ...item, status: 'ready' });
    }
  }

  const saved = store.save('trip', { ...next, packed });

  if (isBack) {
    dressForHome(day);
  }

  return saved;
}

export function deleteTrip(store: DayStore, day: Day, tripId: string) {
  const trip = store.getOrFail('trip', tripId);
  const isAway = trip.state === 'away';

  if (isAway) {
    for (const item of stillPacked(store, trip.packed)) {
      day.save({ ...item, status: 'ready' });
    }
  }

  store.delete('trip', trip.id);

  if (isAway) {
    dressForHome(day);
  }
}

function pack(store: DayStore, day: Day, itemId: string): boolean {
  const item = store.get('item', itemId);
  if (!item) {
    return true;
  }
  if (!canBePacked(item, store.now(), store.getSettings())) {
    return false;
  }

  day.save({ ...day.settle(item), status: 'packed', washAt: undefined, load: undefined });
  return true;
}

function* stillPacked(store: DayStore, itemIds: string[]) {
  for (const itemId of itemIds) {
    const item = store.get('item', itemId);
    if (item?.status === 'packed') {
      yield item;
    }
  }
}

function getWornOnTrip(item: Item, now: number): Item {
  const goesTo = getStatusAfterWearing(item);

  return {
    ...item,
    status: goesTo === 'laundry' ? 'basket' : 'ready',
    wears: goesTo === 'wardrobe' ? 0 : item.wears + 1,
    total: item.total + 1,
    last: now,
  };
}

function dressForHome(day: Day) {
  if (!day.current(day.today())) {
    day.home();
  }
}
