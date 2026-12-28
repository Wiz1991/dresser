// The moment before nothing clean is left: one T-shirt in the wardrobe and the rest in the laundry.
import { getStatusAfterWearing } from '../clothes/cloth.ts';
import { getSlot } from '../clothes/kinds.ts';
import { checkAvailability, getLocation } from '../laundry/availability.ts';
import { needsDryCleaning } from '../laundry/care.ts';
import type { Item, State } from '../types.ts';
import { isOnTrip } from './trip-rules.ts';

export interface RunningOut {
  id: string;
  /** Clean and not on: none or one. */
  left: number;
  /** "T-shirt", and what more than one or none of them is called. */
  one: string;
  many: string;
  /** What is in the laundry of it. */
  items: Item[];
  /** By when some of it has to be in the machine to be dry on the first day without. */
  by: number;
}

const isTop = (item: Item) =>
  getSlot(item) === 'top' && getStatusAfterWearing(item) !== 'wardrobe' && !item.sport;
const GROUPS: { id: string; has: (item: Item) => boolean; one: string; many: string }[] = [
  { id: 'tops', has: item => isTop(item) && !item.home, one: 'top', many: 'tops' },
  { id: 'hometops', has: item => isTop(item) && !!item.home, one: 'home top', many: 'home tops' },
  {
    id: 'bottoms',
    has: item => getSlot(item) === 'bottom' && !item.sport && !item.home,
    one: 'pair of trousers',
    many: 'trousers',
  },
];
/** Whoever owns fewer lives with one in the wash. */
const FEWEST_OWNED = 3;
const FEWEST_IN_LAUNDRY = 2;
const MORNING = 8;

/** The morning after everything clean was worn, one a day. */
function firstDayWithout(now: number, left: number) {
  const morning = new Date(now);
  morning.setDate(morning.getDate() + left + 1);
  return morning.setHours(MORNING, 0, 0, 0);
}

export function getRunningOut(state: State): RunningOut[] {
  const { items, now, settings } = state;
  if (state.trips.some(trip => isOnTrip(trip, now))) {
    return [];
  }
  const outings = state.day.filter(outing => !outing.end);
  const wornNow = new Set(outings.flatMap(({ ids, did }) => ids.filter(id => !did[id])));
  const getPlace = (item: Item) => getLocation(item, now, settings).k;
  return GROUPS.flatMap(({ id, has, one, many }) => {
    const owned = items.filter(
      item => has(item) && !needsDryCleaning(item) && getPlace(item) !== 'away',
    );
    const inLaundry = owned.filter(item => getPlace(item) === 'basket');
    // what is in the machine or drying is as good as clean
    const left = owned.filter(item => getPlace(item) !== 'basket' && !wornNow.has(item.id)).length;
    if (owned.length < FEWEST_OWNED || inLaundry.length < FEWEST_IN_LAUNDRY || left > 1) {
      return [];
    }
    const at = firstDayWithout(now, left);
    const deadlines = inLaundry.map(item => checkAvailability(item, at, now, settings).by ?? at);
    const isTees = id === 'tops' && owned.every(item => item.type === 'tee');
    return [
      {
        id,
        left,
        one: isTees ? 'T-shirt' : one,
        many: isTees ? 'T-shirts' : many,
        items: inLaundry,
        by: Math.max(...deadlines),
      },
    ];
  });
}
