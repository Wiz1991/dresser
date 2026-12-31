import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { getStyles } from '@komoda/domain/outfits/style-match.ts';
import { suggestOutfit } from '@komoda/domain/outfits/suggest-outfit.ts';
import { getAvailabilityAt } from '@komoda/domain/planning/timeline.ts';
import { getOutfitContext } from '@komoda/domain/planning/weather.ts';
import type { ChatCard, Item, Occasion, State } from '@komoda/domain/types.ts';

export type Look = Extract<ChatCard, { kind: 'looks' }>['looks'][number];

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
