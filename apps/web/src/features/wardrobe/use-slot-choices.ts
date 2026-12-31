import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { checkAvailability } from '@komoda/domain/laundry/availability.ts';
import type { OutfitContext } from '@komoda/domain/outfits/context.ts';
import type { Outfit } from '@komoda/domain/outfits/outfit.ts';
import { scoreOutfit } from '@komoda/domain/outfits/score.ts';
import { suitsStyle } from '@komoda/domain/outfits/style-match.ts';
import { getUsedItems } from '@komoda/domain/planning/timeline.ts';
import type { Item, Slot } from '@komoda/domain/types.ts';
import { useMemo } from 'react';
import { useApp } from '../../lib/store.tsx';

export const OPTIONAL_SLOTS: Slot[] = ['outer', 'mid', 'extra'];

export function useSlotChoices(
  place: Slot | undefined,
  outfit: Outfit,
  context: OutfitContext,
  items: Item[],
) {
  const { state } = useApp();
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
