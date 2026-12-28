// Looks a photographed garment up by its label, and adds what the shop says about it. The label is believed over the shop, and the shop over the photo.

import { AppError } from '../../../domain/fail.ts';
import type { Draft, Fibre, Item, ItemPhotos, ShopMatch } from '../../../domain/types.ts';
import { hasSearch } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { findGarmentPictureElsewhere } from '../imports/other-shops.ts';
import { getGarmentPicture } from '../imports/product/garment-pictures.ts';
import type { Product } from '../imports/product/product-types.ts';
import { toItem } from '../imports/product/to-item.ts';
import { findByLabel, type LabelClues } from '../imports/product-finder/product-finder.agent.ts';
import { chooseShade, isSameColour } from './shade.ts';

type DraftChange = (draft: Draft) => Partial<Draft>;

interface LabelledProduct {
  product: Product;
  photos: Partial<ItemPhotos>;
  /** the number on the label that the shop's page shows too */
  number?: string;
}

/** Said when the label gave something to look for, and no shop had it. */
export const NOT_FOUND = 'Not found in shops';

/** Returns what to change in the draft. The draft may have been edited in the meantime, so the change is worked out when it is made. */
export async function searchProduct(
  context: AppContext,
  draft: Draft,
  clues: LabelClues,
): Promise<DraftChange> {
  const { exact, maybe, isMissing } = await getProductOnLabel(context, draft.item, clues);
  if (exact) {
    return now => addProduct(now, exact.product, exact.photos, exact.number);
  }
  if (maybe.length) {
    return () => ({ candidates: maybe });
  }
  return ({ notes = [] }) => (isMissing ? { notes: [...new Set([...notes, NOT_FOUND])] } : {});
}

export async function getProductOnLabel(
  context: AppContext,
  item: Partial<Item>,
  clues: LabelClues,
): Promise<{ exact?: LabelledProduct; maybe: ShopMatch[]; isMissing: boolean }> {
  const found = await findByLabel(context, clues).catch(error => {
    if (!(error instanceof AppError)) {
      throw error;
    }
    context.log.info({ code: error.code }, 'product not looked up');
    return null;
  });
  if (!found?.exact) {
    // a search that was not made or that failed says nothing
    return { maybe: found?.maybe ?? [], isMissing: !!found && hasSearch() };
  }
  const { exact: product, others, number } = found;
  const photos = await picturesOfIt(context, product, others, item);
  return { exact: { product, photos, number }, maybe: [], isMissing: false };
}

/** The shop's picture shows the garment better than a photo at home, as long as nobody is wearing it. */
async function picturesOfIt(
  context: AppContext,
  product: Product,
  others: Product[],
  item: Partial<Item>,
): Promise<Partial<ItemPhotos>> {
  const about = { name: product.name, type: item.type, colour: item.colour ?? product.colour };
  const isOtherColour = isSameColour(about.colour, product.colour) === false;
  const picture =
    isOtherColour && !product.colours?.length
      ? null
      : await getGarmentPicture(context, product, about).catch(() => null);
  if (picture?.photos.shop && !picture.photos.worn) {
    return { shop: picture.photos.shop, shown: 'shop' };
  }
  const elsewhere = await findGarmentPictureElsewhere(context, others, about).catch(() => null);
  if (elsewhere) {
    return { shop: elsewhere, shown: 'shop' };
  }
  return picture?.photos ?? {};
}

/** `number`: the one on the label that the shop's page shows too. Labels print several, and only this one is sure to be the product's. */
function addProduct(
  draft: Draft,
  product: Product,
  photos: Partial<ItemPhotos> = {},
  number?: string,
): Partial<Draft> {
  const { item, unsure } = toItem(product, draft.item);
  if (number && item.src?.code !== 'you') {
    item.code = number;
    item.src = { ...item.src, code: 'label' };
  }
  if (item.colour && item.hex) {
    item.hex = chooseShade(item.colour, { hex: item.hex, name: '' }).hex;
  }
  const more = [...(draft.item.photos?.more ?? []), ...(photos.more ?? [])];
  item.photos = { ...draft.item.photos, ...photos, ...(more.length && { more }) };
  return {
    item,
    ...getLabelDoubts(draft, item, product, unsure),
    ...(product.sizes.length > 1 && getSizes(product)),
  };
}

/** What was hard to read on the label stays in doubt while the label is where it comes from, unless the shop says the same. `unsure`: what the shop leaves open. */
export function getLabelDoubts(
  draft: Draft,
  item: Partial<Item>,
  product: Product,
  unsure: string[],
): Pick<Draft, 'unsure' | 'notes'> {
  const isFromLabel = (fact: string) => item.src?.[fact as 'comp'] === 'label';
  const doubts = new Set([...draft.unsure.filter(isFromLabel), ...unsure]);
  let notes = draft.notes?.filter(note => note !== NOT_FOUND);
  if (doubts.has('comp') && isSame(product.comp, draft.item.comp)) {
    doubts.delete('comp');
    notes = notes?.filter(note => note !== 'Check the fibres');
  }
  return { unsure: [...doubts], notes };
}

const getSizes = (product: Product) => ({
  sizes: [...new Set(product.sizes.map(({ size }) => size))],
});
/** The label and the shop say the same, so the reading was right. */
const isSame = (shop: Fibre[], label: Fibre[] = []) =>
  shop.length > 0 &&
  shop.length === label.length &&
  shop.every(a => label.some(b => a.fibre === b.fibre && Math.abs(a.pct - b.pct) < 0.6));
