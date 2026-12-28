// The pictures of a product turned into those of a garment: the garment by itself when the shop has such a picture, else somebody wearing it.
import pMap from 'p-map';
import type { ItemPhotos } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { isStorageUnavailable } from '../../../storage/storage.ts';
import { type GarmentColour, measureGarmentColour } from '../../capture/colour.ts';
import { createCutout } from '../../capture/cutout.ts';
import { getColourHex } from '../../wardrobe/colour-words.ts';
import {
  type About,
  type Choice,
  choosePicture,
  cropToGarment,
  measureClothColour,
} from '../gallery.ts';
import type { Product } from './product-types.ts';
import { downloadPicture, isPictureUrl } from './shop-pictures.ts';

const MOST_DOWNLOADS = 14;

export interface GarmentPictures {
  photos: Pick<ItemPhotos, 'shop' | 'more' | 'worn'>;
  /** what the extraction needs, when the shop only has pictures of somebody wearing it */
  lift?: { views: string[]; tint?: [number, number, number] };
}

/** The pictures of one colour of a product. Empty when the page has several colours and none of them is this one. */
export function getPicturesOfColour(product: Product, colour?: string): string[] {
  if (!colour || !product.colours?.length) {
    return product.images;
  }
  const flatten = (name: string) => name.toLowerCase().replace(/[^\p{L}]/gu, '');
  const same = product.colours.find(({ name }) => flatten(name) === flatten(colour));
  const near = product.colours.filter(
    ({ name }) => getColourHex(name) && getColourHex(name) === getColourHex(colour),
  );
  const match = same ?? (near.length === 1 ? near[0] : undefined);
  return match?.image ? [match.image] : [];
}

/** The pictures of a product, downloaded. The first `sure` ones are given for this colour by the shop. */
export async function downloadPictures(
  product: Product,
  colour?: string,
): Promise<{ all: Buffer[]; sure: number }> {
  const ofColour = getPicturesOfColour(product, colour);
  if (!ofColour.length) {
    return { all: [], sure: 0 };
  }
  const others = product.images.filter(
    address => !product.colours?.length || ofColour.includes(address),
  );
  const addresses = [...new Set([...ofColour, ...others, ...(product.more ?? [])])]
    .filter(isPictureUrl)
    .slice(0, MOST_DOWNLOADS);
  const pictures = await pMap(
    addresses,
    address => downloadPicture(address, ofColour.includes(address) ? 120 : 280),
    { concurrency: 4 },
  );
  return {
    all: pictures.filter(picture => !!picture),
    sure: pictures.slice(0, ofColour.length).filter(picture => !!picture).length,
  };
}

/** The garment by itself, from all the pictures of the product. When there is none: the best one of somebody wearing it, cut to the garment, with the other views. `free`: no question to a model that costs money. */
export async function getGarmentPicture(
  context: AppContext,
  product: Product,
  about: About,
  options: { free?: boolean } = {},
): Promise<GarmentPictures | null> {
  const { all, sure } = await downloadPictures(product, about.colour);
  if (!sure) {
    return null;
  }
  const choice = await choosePicture(context, all, about, sure, options.free);
  try {
    return choice.worn
      ? await saveWorn(context, all, choice)
      : { photos: { shop: await save(context, all[choice.main]) } };
  } catch (error) {
    if (isStorageUnavailable(error)) {
      throw error;
    }
    return null;
  }
}

const save = async (context: AppContext, picture: Buffer, max = 2000) =>
  (await context.media.save(picture, 'shop', { max })).id;

async function saveWorn(
  context: AppContext,
  all: Buffer[],
  choice: Choice,
): Promise<GarmentPictures> {
  const picture = all[choice.main];
  const views: string[] = [];
  for (const i of choice.others) {
    views.push(await save(context, all[i], 1400));
  }
  const cropped = choice.part && (await cropToGarment(picture, choice.part));
  const shop = await save(context, cropped ?? picture);
  const whole = cropped ? [await save(context, picture)] : [];
  const tint = await measureClothColour(picture, choice.cloth);
  const more = [...whole, ...views];
  return {
    photos: { shop, worn: 'done', ...(more.length && { more }) },
    lift: { views, ...(tint && { tint }) },
  };
}

/** Cuts the garment out of its shop picture. Returns what to add to the item; nothing when the result is not good enough. */
export async function cutOutShopPicture(
  context: AppContext,
  shop: string,
): Promise<{ cut?: string; colour?: GarmentColour }> {
  try {
    const { image, confident } = await createCutout(await context.media.read(shop));
    if (!confident) {
      return {};
    }
    const cut = (await context.media.save(image, 'cut')).id;
    const colour = await measureGarmentColour(image).catch(() => undefined);
    return { cut, ...(colour?.metrics && { colour }) };
  } catch (error) {
    if (isStorageUnavailable(error)) {
      throw error;
    }
    context.log.info(
      { err: String((error as Error)?.message ?? error).slice(0, 120) },
      'no cut-out for a shop picture',
    );
    return {};
  }
}
