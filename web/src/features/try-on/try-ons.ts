import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { getOutfitName, getPieces, type Outfit } from '../../../../domain/outfits/outfit.ts';
import { suggestOutfit } from '../../../../domain/outfits/suggest-outfit.ts';
import { isStudioPhoto } from '../../../../domain/photos/studio.ts';
import { getOutfitContext } from '../../../../domain/planning/weather.ts';
import type { Item, State, TryOn } from '../../../../domain/types.ts';

export const toOutfit = (items: Item[]): Outfit =>
  Object.fromEntries(items.map(item => [getSlot(item), item]));

export const nameClothes = (items: Item[]) =>
  items.length === 1 ? items[0].name : getOutfitName(toOutfit(items));

export const getPhotoForNextTryOn = (
  { bodyPhotos }: State,
  { photo }: TryOn,
): string | undefined => {
  const last = bodyPhotos.find(({ id }) => id === photo);
  return last && last.kind !== 'front' && last.kind !== 'studio' ? last.id : undefined;
};

export const findItems = (state: State, ids: string[]) =>
  ids.flatMap(id => state.items.find(item => item.id === id) ?? []);

export const listOwnTryOns = (state: State) =>
  state.tryons
    .filter(tryOn => !tryOn.deal && !isStudioPhoto(tryOn))
    .sort((one, other) => other.created - one.created);

export const hasPhoto = ({ photos }: Item) => !!(photos?.shop || photos?.flat || photos?.front);

export function listClothesOfToday(state: State): string[] {
  if (state.wearing) {
    return state.wearing.ids;
  }

  const best = suggestOutfit(state.items, getOutfitContext(state, 'casual')).ready[0];
  return best ? getPieces(best.o).map(item => item.id) : [];
}
