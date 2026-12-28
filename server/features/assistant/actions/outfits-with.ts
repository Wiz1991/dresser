import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { getStyles } from '../../../../domain/outfits/style-match.ts';
import { suggestOutfit } from '../../../../domain/outfits/suggest-outfit.ts';
import { getAvailabilityAt } from '../../../../domain/planning/timeline.ts';
import { getOutfitContext } from '../../../../domain/planning/weather.ts';
import type { ChatCard, Item, Occasion, State } from '../../../../domain/types.ts';

export type Look = Extract<ChatCard, { kind: 'looks' }>['looks'][number];

/** One good outfit with a piece for every style it can be worn in, or only for this one. */
export function getOutfitsWith(state: State, item: Item, onlyStyle?: string | null): Look[] {
  const styles = onlyStyle ? [onlyStyle as Occasion] : getStyles(item);
  return styles.flatMap(style => {
    const { ready, wash } = suggestOutfit(state.items, getOutfitContext(state, style), {
      n: 1,
      lock: { [getSlot(item)]: item },
      avail: getAvailabilityAt(state, state.now),
    });
    const outfit = ready[0] ?? wash?.outfit;
    return outfit ? [{ style, ids: outfit.ids }] : [];
  });
}
