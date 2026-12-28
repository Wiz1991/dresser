import { getWardrobeDay } from '../../../../domain/time.ts';
import type { State } from '../../../../domain/types.ts';

/** What is worn at home, on or in the laundry. `on`: since when, if it is on today. */
export function findHomeOutfit(state: State) {
  const on = state.day.findLast(
    outing => outing.home && !outing.end && getWardrobeDay(outing.at) === getWardrobeDay(state.now),
  );
  const ids = new Set([...(on?.ids ?? []), ...state.settings.homeSet]);
  const items = [...ids].map(id => state.items.find(item => item.id === id)).filter(item => !!item);
  return { on, items };
}
