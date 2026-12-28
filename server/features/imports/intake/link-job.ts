// Job draft.link: a product link, a code from a tag, words, or the text of a shop page.
import { mentionsOnlyUnderwear } from '../../../../domain/clothes/garment-words.ts';
import { NOT_KEPT } from '../../../../domain/clothes/kinds.ts';
import { capitalise } from '../../../../domain/clothes/names.ts';
import type { Item } from '../../../../domain/types.ts';
import { hasSearch } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { type ProductLink, parseProductLink } from '../../capture/product-link.ts';
import { findColour } from '../../wardrobe/colour-words.ts';
import { isUntracked } from '../../wardrobe/kind-words.ts';
import { nameDraft } from '../../wardrobe/wording.ts';
import { parseProductText } from '../product/product-in-text.ts';
import type { MissedPage } from '../product/product-types.ts';
import { readProduct } from '../product/read-product.ts';
import { getShopByUrl } from '../product/shops.ts';
import { type Code, getProductCode } from '../product-code.ts';
import { findByLabel, findProducts } from '../product-finder/product-finder.agent.ts';
import { readChart } from '../size-chart.ts';
import { applyProduct } from './apply-product.ts';
import {
  GUESSED_FACTS,
  markDraftFailed,
  READY,
  UNSURE_WHEN_SEARCHED,
  updateDraft,
} from './drafts.ts';
import { findLink, getFactsFromUrl, getPathWords } from './shared-link.ts';

export async function runLink(
  context: AppContext,
  { id: draftId, text }: { id: string; text: string },
): Promise<void> {
  const draft = context.store.get('draft', draftId);
  if (!draft) {
    return;
  }
  const url = findLink(text);
  // the page itself, copied by hand because the shop keeps servers out
  const isPageText = text.length > 300 || text.trim().split('\n').length > 4;
  if (isPageText) {
    return readPageText(context, draftId, text, url ?? draft.item.url);
  }
  if (!url && mentionsOnlyUnderwear(text)) {
    return markDraftFailed(context, draftId, NOT_KEPT);
  }
  const labelLink = parseProductLink(text);
  if (labelLink) {
    return readLabelLink(context, draftId, labelLink);
  }
  return url ? readShopLink(context, draftId, url) : lookUpWords(context, draftId, text);
}

/* ---------- the text of a page ---------- */
async function readPageText(context: AppContext, draftId: string, text: string, url?: string) {
  updateDraft(context, draftId, { step: 'Reading the text' });
  const { product, sure } = await parseProductText(context, text, url);
  if (!product) {
    return markDraftFailed(
      context,
      draftId,
      'No product was found in that text. Copy the part of the page with the name, price and composition.',
    );
  }
  await applyProduct(context, draftId, { ...product, url: url ?? '' });
  if (!sure) {
    updateDraft(context, draftId, ({ unsure }) => ({
      unsure: [...new Set([...unsure, 'name', 'type', 'price'])],
    }));
  }
  updateDraft(context, draftId, ({ item }) => {
    if (!item.type || !item.size) {
      return {};
    }
    const chart = readChart(text, item.type, item.size);
    return chart.kind === 'garment' && !item.fit
      ? { item: { ...item, fit: chart.fit, src: { ...item.src, fit: 'shop' } } }
      : {};
  });
}

/* ---------- a link ---------- */
async function readShopLink(context: AppContext, draftId: string, url: string) {
  const facts = getFactsFromUrl(url);
  updateDraft(context, draftId, ({ item }) => ({
    step: `Opening ${getShopByUrl(new URL(url).hostname).name}`,
    item: { ...facts, ...item, url, src: { ...facts.src, ...item.src } },
  }));
  const page = await readProduct(context, url);
  if (page.state !== 'ok') {
    return goOnWithAddress(context, draftId, url, page);
  }
  forgetGuesses(context, draftId);
  return applyProduct(context, draftId, page.product, { html: page.html });
}

/** The address alone may be enough to start with; the person fills in the rest. */
async function goOnWithAddress(
  context: AppContext,
  draftId: string,
  url: string,
  page: MissedPage,
) {
  const draft = context.store.get('draft', draftId);
  if (!draft) {
    return;
  }
  const { item } = draft;
  if (!item.type && getPathWords(url).some(isUntracked)) {
    return markDraftFailed(context, draftId, NOT_KEPT);
  }
  if (page.state !== 'blocked' || !item.name) {
    return markDraftFailed(context, draftId, page.message);
  }
  await nameDraft(context, draftId);
  updateDraft(context, draftId, {
    ...READY,
    notes: [page.message],
    unsure: (['name', 'type', 'colour', 'size'] as const).filter(
      fact => item.src?.[fact] === 'guess' || !item[fact],
    ),
  });
}

/** Guesses made from the address give way to what the page says. */
function forgetGuesses(context: AppContext, draftId: string) {
  updateDraft(context, draftId, draft => {
    const src = { ...draft.item.src };
    const item: Partial<Item> = { ...draft.item };
    for (const fact of GUESSED_FACTS) {
      if (src[fact] === 'guess') {
        delete item[fact];
        delete src[fact];
      }
    }
    if (!src.colour) {
      delete item.hex;
    }
    delete item.pattern;
    delete item.texture;
    return { item: { ...item, src } };
  });
}

/** The QR code of a care label. Some brands show the product behind it, others a page about recycling, so the number inside is searched for as well. */
async function readLabelLink(context: AppContext, draftId: string, link: ProductLink) {
  const { ean, site, url } = link;
  updateDraft(context, draftId, ({ item }) => ({
    step: 'Looking up the label',
    item: { ...item, code: ean, src: { ...item.src, code: 'label' } },
  }));
  const page = await readProduct(context, url, { web: false }).catch(() => null);
  if (page?.state === 'ok') {
    return applyProduct(context, draftId, page.product, { html: page.html });
  }
  const found = hasSearch() ? await findByLabel(context, { ean, ...(site && { site }) }) : null;
  if (found?.exact) {
    return applyProduct(context, draftId, found.exact, { others: found.others });
  }
  if (found?.maybe.length) {
    updateDraft(context, draftId, {
      ...READY,
      candidates: found.maybe,
      unsure: UNSURE_WHEN_SEARCHED,
    });
    return;
  }
  markDraftFailed(
    context,
    draftId,
    'This code leads to no product. Take a photo of the whole label instead.',
  );
}

/* ---------- a code or words ---------- */
async function lookUpWords(context: AppContext, draftId: string, text: string) {
  const code = getProductCode(text, context.store.getSettings().country);
  if (!code) {
    updateDraft(context, draftId, { step: `Searching for "${text.trim().slice(0, 40)}"` });
  } else if (await openPageOfCode(context, draftId, text, code)) {
    return;
  }
  if (!hasSearch()) {
    return markDraftFailed(
      context,
      draftId,
      code
        ? `${code.shop ?? 'The shop'} could not be asked about ${code.code} directly. Paste the link of the product page.`
        : 'Searching by name is not set up on this server. Paste the link of the product page.',
    );
  }
  const candidates = await findProducts(context, text, code);
  if (!candidates.length) {
    return markDraftFailed(
      context,
      draftId,
      code
        ? `Nothing was found for ${code.code}. It may no longer be sold. Take a photo of it instead.`
        : 'Nothing was found. Add the shop or the colour, or paste a link.',
    );
  }
  updateDraft(context, draftId, { ...READY, candidates, unsure: UNSURE_WHEN_SEARCHED });
}

/** Tries the pages that the shop of this code would have for it. False when none of them is about it. */
async function openPageOfCode(context: AppContext, draftId: string, text: string, code: Code) {
  // "Uniqlo 450531 navy"
  const colour = text.length > code.code.length + 3 ? findColour(text) : null;
  updateDraft(context, draftId, ({ item }) => ({
    step: code.shop ? `Looking it up at ${code.shop}` : 'Looking up the barcode',
    item: {
      ...(colour && { colour: capitalise(colour) }),
      ...item,
      code: code.code,
      src: { ...(colour && { colour: 'you' as const }), ...item.src, code: 'label' },
    },
  }));
  const number = code.code.replace(/\W/g, '');
  for (const url of code.urls) {
    const page = await readProduct(context, url, { web: false }).catch(() => null);
    if (page?.state === 'ok' && page.product.url.replace(/\W/g, '').includes(number)) {
      await applyProduct(context, draftId, page.product, { html: page.html });
      return true;
    }
  }
  return false;
}
