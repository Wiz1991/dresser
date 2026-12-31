import { getCodeFromUrl } from '@komoda/documents/product-pages/product-address.ts';
import type { FoundPage, Product } from '@komoda/documents/product-pages/product-types.ts';
import { findShopByName, getShopByUrl } from '@komoda/documents/product-pages/shops.ts';
import { DAY } from '@komoda/domain/time.ts';
import type { Draft, Item } from '@komoda/domain/types.ts';
import { parseWebUrl } from '@komoda/domain/web-address.ts';
import { getColourHex } from '@komoda/domain/words/colour-words.ts';
import { findType } from '@komoda/domain/words/kind-words.ts';
import type { AppContext } from '../../../context.ts';
import { identifyGarment } from '../../capture/identify.ts';
import { type GarmentPictures, getGarmentPicture } from '../product/garment-pictures.ts';
import { readProduct } from '../product/read-product.ts';
import { downloadShopPicture } from '../product/shop-pictures.ts';
import { toItem } from '../product/to-item.ts';
import { getProductCode } from '../product-code.ts';
import { getFitFromPage } from './apply-product.ts';
import { ignoreUntracked, READY, updateDraft } from './drafts.ts';
import { showWorn } from './lift-job.ts';

export async function runShop(
  context: AppContext,
  { id: draftId, image, url }: { id: string; image?: string; url?: string },
) {
  let draft: Draft | null = context.store.get('draft', draftId) ?? null;
  if (draft && !draft.item.photos?.shop && image) {
    draft = await addPictureOfMessage(context, draft, image);
  }
  if (!draft) {
    return;
  }

  let pictures: GarmentPictures | null = null;
  const address = getPage(context, draft.item, url);
  const page = address ? await openUnlessShut(context, address) : null;

  if (page && isSameGarment(draft.item, page.product.name)) {
    ({ draft, pictures } = await addPage(context, draft, page));

    if (!draft) {
      return;
    }
  }

  const shop = draft.item.photos?.shop;

  if (shop && !draft.item.type) {
    const seen = await identifyGarment(context, draft).catch(ignoreUntracked);

    if (!seen) {
      context.store.change(() => context.store.delete('draft', draftId));
      return;
    }

    updateDraft(context, draftId, seen);
  }

  if (pictures?.lift) {
    showWorn(context, draftId, pictures, 'later');
    return;
  }

  updateDraft(context, draftId, READY);

  if (shop) {
    context.jobs.add('draft.cut', { draft: draftId, shop });
  }
}

async function addPictureOfMessage(context: AppContext, draft: Draft, image: string) {
  const shop = await downloadShopPicture(context, [image], { min: 60 });

  return shop
    ? updateDraft(context, draft.id, ({ item }) => ({
        item: { ...item, photos: { ...item.photos, shop } },
      }))
    : draft;
}

function getPage(context: AppContext, item: Partial<Item>, link?: string): string | undefined {
  const code = item.code ? getProductCode(item.code, context.store.getSettings().country) : null;
  const shop = findShopByName(item.store ?? '')?.name;

  const isLinkToShop =
    link &&
    /^https?:/i.test(link) &&
    getCodeFromUrl(link) &&
    getShopByUrl(parseWebUrl(link).hostname).name === shop;
  if (isLinkToShop) {
    return link;
  }

  return code && code.shop === shop ? code.urls[0] : undefined;
}

const shutAt = new Map<string, number>();

async function openUnlessShut(context: AppContext, url: string): Promise<FoundPage | null> {
  const host = new URL(url).hostname;
  if (Date.now() - (shutAt.get(host) ?? 0) < DAY) {
    return null;
  }

  const page = await readProduct(context, url, { web: false }).catch(() => null);
  if (page?.state === 'blocked') {
    shutAt.set(host, Date.now());
  }

  return page?.state === 'ok' ? page : null;
}

export function isSameGarment(item: Pick<Partial<Item>, 'name' | 'type'>, title: string): boolean {
  const type = findType(title);
  const getWords = (text = ''): string[] => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
  const known = getWords(item.name);

  return (
    !type || !item.type || type === item.type || getWords(title).some(word => known.includes(word))
  );
}

async function addPage(context: AppContext, draft: Draft, { product, html }: FoundPage) {
  const { name, type, colour } = draft.item;
  const { item } = toItem({ ...product, colour: colour ? undefined : product.colour }, draft.item);

  const pictures =
    item.photos?.shop || !mayBeSameColour(product, colour)
      ? null
      : await getGarmentPicture(context, product, { name, type, colour }, { free: true });

  const fit = await getFitFromPage(html, item);

  const changed = updateDraft(context, draft.id, current => ({
    item: {
      ...item,
      ...current.item,
      comp: item.comp,
      care: item.care,
      url: item.url,
      ...(pictures && { photos: { ...current.item.photos, ...pictures.photos } }),
      ...(fit && { fit }),
      src: { ...item.src, ...current.item.src, ...(fit && { fit: 'shop' as const }) },
    },
  }));

  return { draft: changed, pictures };
}

const mayBeSameColour = (product: Product, colour?: string) =>
  !product.colour || !colour || getColourHex(product.colour) === getColourHex(colour);
