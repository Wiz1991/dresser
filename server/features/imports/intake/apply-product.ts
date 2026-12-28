// Fills a draft with what a product page says, and with its picture.
import { NOT_KEPT } from '../../../../domain/clothes/kinds.ts';
import type { Draft, Item } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { runInChildProcess } from '../../../jobs/child-process.ts';
import { getLabelDoubts } from '../../capture/draft-product.ts';
import { identifyGarment } from '../../capture/identify.ts';
import { isSameColour } from '../../capture/shade.ts';
import { isUntracked } from '../../wardrobe/kind-words.ts';
import { nameDraft } from '../../wardrobe/wording.ts';
import { findGarmentPictureElsewhere } from '../other-shops.ts';
import { type GarmentPictures, getGarmentPicture } from '../product/garment-pictures.ts';
import type { Product } from '../product/product-types.ts';
import { toItem } from '../product/to-item.ts';
import { markDraftFailed, orNullWhenNotKept, READY, updateDraft } from './drafts.ts';
import { showWorn } from './lift-job.ts';

interface Page {
  html?: string;
  /** the same product at other shops, when a search has found them already */
  others?: Product[];
}

export async function applyProduct(
  context: AppContext,
  draftId: string,
  product: Product,
  { html, others }: Page = {},
) {
  const draft = context.store.get('draft', draftId);
  if (!draft) {
    return;
  }
  if (isUntracked(product.name) && !draft.item.type) {
    markDraftFailed(context, draftId, NOT_KEPT);
    return;
  }
  const item = await applyFacts(context, draft, product, html);
  const hasOwnPhoto = !!item.photos?.front;
  // both take a few seconds, and the pictures are compared with the words of the shop
  const naming = nameDraft(context, draftId);
  const pictures = await picturesFor(context, product, item, others);
  await naming;
  const shop = item.photos?.shop ?? pictures?.photos.shop;
  const current = pictures
    ? addPictures(context, draftId, pictures, hasOwnPhoto)
    : context.store.get('draft', draftId);
  if (!current) {
    return;
  }
  if (shop && (!current.item.type || !current.item.colour)) {
    updateDraft(context, draftId, { step: 'Looking at the picture' });
    const seen = await identifyGarment(context, current).catch(orNullWhenNotKept);
    if (!seen) {
      markDraftFailed(context, draftId, NOT_KEPT);
      return;
    }
    updateDraft(context, draftId, seen);
  }
  if (pictures?.lift) {
    // a photo of one's own is there to show, so nothing has to be made
    showWorn(context, draftId, pictures, hasOwnPhoto ? 'done' : 'busy', !!others);
  } else if (shop) {
    updateDraft(context, draftId, { step: 'Cutting out the picture' });
    context.jobs.add('draft.cut', { draft: draftId, shop });
  } else {
    updateDraft(context, draftId, READY);
  }
}

/** Everything but the pictures. Gives the item as it is with them. */
async function applyFacts(context: AppContext, draft: Draft, product: Product, html?: string) {
  const { item, unsure } = toItem(product, draft.item);
  const doubts = getLabelDoubts(draft, item, product, unsure);
  const notes = [...(doubts.notes ?? [])];
  if (product.how === 'search') {
    notes.push(
      `${product.shop} does not let this server in, so these facts come from a web search.`,
    );
  }
  const fit = await getFitFromPage(html, item);
  if (fit && !item.fit) {
    item.fit = fit;
    item.src = { ...item.src, fit: 'shop' };
  }
  const sizes = [...new Set(product.sizes.map(({ size }) => size))];
  updateDraft(context, draft.id, {
    item,
    unsure: doubts.unsure,
    candidates: undefined,
    step: 'Getting the picture',
    ...(product.sizes.length > 1 && { sizes }),
    notes: notes.length ? notes : undefined,
  });
  return item;
}

/** What the garment measures in its size, when the page has a chart of that. */
export async function getFitFromPage(html: string | undefined, item: Partial<Item>) {
  if (!html || !item.type || !item.size) {
    return;
  }
  const chart = await runInChildProcess('chart', html, item.type, item.size, true).catch(
    () => null,
  );
  return chart?.kind === 'garment' ? chart.fit : undefined;
}

/** Null when it has a shop picture already, or when the page only shows another colour than the photo of one's own. */
async function picturesFor(
  context: AppContext,
  product: Product,
  item: Partial<Item>,
  others?: Product[],
): Promise<GarmentPictures | null> {
  const about = {
    name: item.name,
    type: item.type,
    colour: item.src?.colour === 'guess' ? undefined : item.colour,
  };
  const isOtherColour =
    !!item.photos?.front &&
    !product.colours?.length &&
    isSameColour(about.colour, product.colour) === false;
  if (item.photos?.shop || isOtherColour) {
    return null;
  }
  const pictures = await getGarmentPicture(context, product, about);
  if (pictures?.lift && others?.length) {
    const alone = await findGarmentPictureElsewhere(context, others, about);
    return alone ? { photos: { shop: alone } } : pictures;
  }
  return pictures;
}

const addPictures = (
  context: AppContext,
  draftId: string,
  pictures: GarmentPictures,
  hasOwnPhoto: boolean,
) =>
  updateDraft(context, draftId, ({ item }) => ({
    item: {
      ...item,
      photos: {
        ...item.photos,
        ...pictures.photos,
        // the shop's picture before one's own, unless somebody is wearing it
        ...(hasOwnPhoto && !pictures.lift && { shown: 'shop' as const }),
      },
    },
  }));
