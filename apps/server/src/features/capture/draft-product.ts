import type { Product } from '@komoda/documents/product-pages/product-types.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import type { Draft, Fibre, Item, ItemPhotos, ShopMatch } from '@komoda/domain/types.ts';
import { hasSearch } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { findGarmentPictureElsewhere } from '../imports/other-shops.ts';
import { getGarmentPicture } from '../imports/product/garment-pictures.ts';
import { toItem } from '../imports/product/to-item.ts';
import { findByLabel, type LabelClues } from '../imports/product-finder/product-finder.agent.ts';
import { chooseShade, isSameColour } from './shade.ts';

type DraftChange = (draft: Draft) => Partial<Draft>;

interface LabelledProduct {
  product: Product;
  photos: Partial<ItemPhotos>;
  number?: string;
}

export const NOT_FOUND = 'Not found in shops';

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
    return { maybe: found?.maybe ?? [], isMissing: !!found && hasSearch(context) };
  }

  const { exact: product, others, number } = found;
  const photos = await getPicturesOfIt(context, product, others, item);
  return { exact: { product, photos, number }, maybe: [], isMissing: false };
}

async function getPicturesOfIt(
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

const isSame = (shop: Fibre[], label: Fibre[] = []) =>
  shop.length > 0 &&
  shop.length === label.length &&
  shop.every(a => label.some(b => a.fibre === b.fibre && Math.abs(a.pct - b.pct) < 0.6));
