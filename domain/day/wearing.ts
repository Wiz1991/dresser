import type { Occasion } from '../types.ts';
import type { Day } from './day.ts';
import type { DayStore } from './day-store.ts';

interface OutfitWorn {
  ids: string[];
  occ: Occasion;
  planId?: string;
  change?: boolean;
  passed?: string[];
}

export function wearOutfit(day: Day, { change, ...outfit }: OutfitWorn) {
  const isChanged = change && day.change(outfit.ids);
  if (!isChanged) {
    day.wear(outfit);
  }
}

interface HomeOutfit {
  on?: boolean;
  ids?: string[];
  set?: string[];
  add?: string;
}

export function wearAtHome(
  store: DayStore,
  day: Day,
  { on = true, ids, set, add }: HomeOutfit = {},
) {
  if (add) {
    day.addHome(add);
  } else if (on) {
    day.home(ids, set?.filter(itemId => store.get('item', itemId)) ?? ids);
  } else {
    day.endHome();
  }
}
