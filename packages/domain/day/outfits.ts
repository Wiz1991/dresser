import type { SavedOutfit } from '../types.ts';
import type { DayStore } from './day-store.ts';

function getOwnPieces(store: DayStore, ids: string[]) {
  const pieces = [...new Set(ids)];

  for (const piece of pieces) {
    store.getOrFail('item', piece);
  }

  return pieces;
}

export const saveOutfit = (store: DayStore, { name, ids }: Pick<SavedOutfit, 'name' | 'ids'>) =>
  store.save('outfit', {
    id: store.newId('f'),
    name,
    ids: getOwnPieces(store, ids),
    created: store.now(),
  });

export function changeOutfit(
  store: DayStore,
  outfitId: string,
  change: Partial<Pick<SavedOutfit, 'name' | 'ids'>>,
) {
  const outfit = store.getOrFail('outfit', outfitId);
  const ids = change.ids ? getOwnPieces(store, change.ids) : outfit.ids;
  return store.save('outfit', { ...outfit, name: change.name ?? outfit.name, ids });
}
