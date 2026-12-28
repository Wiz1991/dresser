import { useMemo } from 'react';
import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { checkAvailability } from '../../../../domain/laundry/availability.ts';
import type { OutfitContext } from '../../../../domain/outfits/context.ts';
import type { Outfit } from '../../../../domain/outfits/outfit.ts';
import { scoreOutfit } from '../../../../domain/outfits/score.ts';
import { suitsStyle } from '../../../../domain/outfits/style-match.ts';
import { getUsedItems } from '../../../../domain/planning/timeline.ts';
import type { Item, Slot } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

/** An outfit is complete without these. */
export const OPTIONAL_SLOTS: Slot[] = ['outer', 'mid', 'extra'];

/** Every piece for one slot, best with the rest of the outfit first, and apart from them what cannot be worn now. */
export function useSlotChoices(
  place: Slot | undefined,
  outfit: Outfit,
  context: OutfitContext,
  items: Item[],
) {
  const { state: state } = useApp();
  const at = context.at ?? context.now;
  return useMemo(() => {
    const used = getUsedItems(state, at);
    if (!place) {
      return { ready: [], unavailable: [], used };
    }
    const currentId = outfit[place]?.id;
    const fitting = items.filter(item => getSlot(item) === place && suitsStyle(item, context.occ));
    const canWear = (item: Item) => {
      const usedUntil = used.get(item.id)?.end;
      const answer = checkAvailability(item, at, context.now, state.settings, usedUntil);
      return item.id === currentId || answer.k === 'yes';
    };
    const scores = new Map(
      fitting.map(item => [item.id, scoreOutfit({ ...outfit, [place]: item }, context)]),
    );
    const compare = (one: Item, other: Item) =>
      +(other.id === currentId) - +(one.id === currentId) ||
      scores.get(other.id)! - scores.get(one.id)!;
    return {
      ready: fitting.filter(canWear).sort(compare),
      unavailable: fitting.filter(item => !canWear(item)).sort(compare),
      used,
    };
  }, [items, place, outfit, context, at, state]);
}
