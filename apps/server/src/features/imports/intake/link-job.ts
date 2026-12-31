import type { MissedPage } from '@komoda/documents/product-pages/product-types.ts';
import { getShopByUrl } from '@komoda/documents/product-pages/shops.ts';
import { readChart } from '@komoda/documents/size-charts/read-chart.ts';
import { mentionsOnlyUnderwear } from '@komoda/domain/clothes/garment-words.ts';
import { NOT_KEPT } from '@komoda/domain/clothes/kinds.ts';
import { capitalise } from '@komoda/domain/clothes/names.ts';
import type { Item } from '@komoda/domain/types.ts';
import { findColour } from '@komoda/domain/words/colour-words.ts';
import { isUntracked } from '@komoda/domain/words/kind-words.ts';
import { hasSearch } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { type ProductLink, parseProductLink } from '../../capture/product-link.ts';
import { nameDraft } from '../../wardrobe/wording.ts';
import { parseProductText } from '../product/product-in-text.ts';
import { readProduct } from '../product/read-product.ts';
import { type Code, getProductCode } from '../product-code.ts';
import { findByLabel, findProducts } from '../product-finder/product-finder.agent.ts';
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

async function readPageText(context: AppContext, draftId: string, text: string, url?: string) {
  updateDraft(context, draftId, { step: 'Reading the text' });
  const { product, sure } = await parseProductText(context, text, url);

  if (!product) {
    return markDraftFailed(
      context,
      draftId,
      'No product found in this text. Copy the part of the page with the name, price and material.',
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

  const found = hasSearch(context)
    ? await findByLabel(context, { ean, ...(site && { site }) })
    : null;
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
    'No product found for this code. Take a photo of the whole label instead.',
  );
}

async function lookUpWords(context: AppContext, draftId: string, text: string) {
  const code = getProductCode(text, context.store.getSettings().country);

  if (!code) {
    updateDraft(context, draftId, { step: `Searching for "${text.trim().slice(0, 40)}"` });
  } else if (await openPageOfCode(context, draftId, text, code)) {
    return;
  }

  if (!hasSearch(context)) {
    return markDraftFailed(
      context,
      draftId,
      code
        ? `Couldn’t look up ${code.code} at ${code.shop ?? 'the shop'}. Paste the link to the product page.`
        : 'This server can’t search by name. Paste the link to the product page.',
    );
  }

  const candidates = await findProducts(context, text, code);

  if (!candidates.length) {
    return markDraftFailed(
      context,
      draftId,
      code
        ? `Nothing found for ${code.code}. It may no longer be sold. Take a photo of it instead.`
        : 'Nothing found. Add the shop or the colour, or paste a link.',
    );
  }

  updateDraft(context, draftId, { ...READY, candidates, unsure: UNSURE_WHEN_SEARCHED });
}

async function openPageOfCode(context: AppContext, draftId: string, text: string, code: Code) {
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
