import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { getOutfitName, getPieces, type Outfit } from '../../../../domain/outfits/outfit.ts';
import { suggestOutfit } from '../../../../domain/outfits/suggest-outfit.ts';
import { isStudioPhoto } from '../../../../domain/photos/studio.ts';
import { createProductItem, PRODUCT_ID } from '../../../../domain/photos/tried-product.ts';
import { getOutfitContext } from '../../../../domain/planning/weather.ts';
import type { Item, State, TryOn } from '../../../../domain/types.ts';
import { navigate } from '../../lib/route.ts';

export const toOutfit = (items: Item[]): Outfit =>
  Object.fromEntries(items.map(item => [getSlot(item), item]));

export const nameClothes = (items: Item[]) =>
  items.length === 1 ? items[0].name : getOutfitName(toOutfit(items));

export const getPhotoForNextTryOn = (
  { bodyPhotos }: State,
  { photo }: Pick<TryOn, 'photo'>,
): string | undefined => {
  const last = bodyPhotos.find(({ id }) => id === photo);
  return last && last.kind !== 'front' && last.kind !== 'studio' ? last.id : undefined;
};

export const isProduct = ({ id }: Item) => id === PRODUCT_ID;

export function findItems(state: State, ids: string[], product?: Partial<Item>) {
  const items = product ? [...state.items, createProductItem(product)] : state.items;
  return ids.flatMap(id => items.find(item => item.id === id) ?? []);
}

export const findTriedItems = (state: State, { ids, product }: TryOn) =>
  findItems(state, product ? [...ids, PRODUCT_ID] : ids, product);

export const findProductTryOn = ({ tryons }: State, url: string) =>
  tryons.find(({ state, product }) => state === 'ready' && product?.url === url);

const PRODUCT_TO_TRY = 'dresserProductToTry';

export function openProductTryOn(product: Partial<Item>, ownIds: string[] = []) {
  sessionStorage.setItem(PRODUCT_TO_TRY, JSON.stringify(product));
  navigate(`tryon-${[PRODUCT_ID, ...ownIds].map(encodeURIComponent).join()}`);
}

export function getProductToTry(): Partial<Item> | undefined {
  const kept = sessionStorage.getItem(PRODUCT_TO_TRY);
  return kept ? JSON.parse(kept) : undefined;
}

export const listOwnTryOns = (state: State) =>
  state.tryons
    .filter(tryOn => !isStudioPhoto(tryOn))
    .sort((one, other) => other.created - one.created);

export const hasPhoto = ({ photos }: Item) => !!(photos?.shop || photos?.flat || photos?.front);

export function listClothesOfToday(state: State): string[] {
  if (state.wearing) {
    return state.wearing.ids;
  }

  const best = suggestOutfit(state.items, getOutfitContext(state, 'casual')).ready[0];
  return best ? getPieces(best.o).map(item => item.id) : [];
}
