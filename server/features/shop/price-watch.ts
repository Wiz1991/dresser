import { AppError } from '../../../domain/app-error.ts';
import { DAY, HOUR, toDayKey } from '../../../domain/time.ts';
import type { Watch } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { addNotice, removeNotice } from '../notifications/notifications.ts';

import {
  copyPicture,
  deletePicture,
  formatPrice,
  type ProductPage,
  readProductPage,
} from './product-page.ts';

const TRIES = 5;
const A_REAL_DROP = 0.97;
const LINK = '#wardrobe-wanted';
const getTomorrow = (now: number) => now + (20 + Math.random() * 8) * HOUR;
const getNoticeKey = (watchId: string, what: string) => `watch:${watchId}:${what}`;

export function removePriceNotice(context: AppContext, watchId: string) {
  for (const notice of context.store.getAll('notice')) {
    if (notice.key.startsWith(getNoticeKey(watchId, ''))) {
      removeNotice(context, notice.key);
    }
  }
}

const stillOn = (context: AppContext, watchId: string) => {
  const watch = context.store.get('watch', watchId);
  return watch && watch.state !== 'off' ? watch : undefined;
};

async function readPriced(context: AppContext, watch: Watch) {
  const page = await readProductPage(context, watch.url, watch.size);
  if (page.price === undefined) {
    throw new AppError(422, 'no_price', 'There is no price on this page that Komoda can read.');
  }

  return { ...page, price: page.price };
}

async function noteFailure(context: AppContext, watchId: string, reason: string) {
  const watch = stillOn(context, watchId);
  if (!watch) {
    return;
  }

  const now = Date.now();
  const fails = (watch.fails ?? 0) + 1;
  const isBroken = fails >= TRIES;

  context.store.change(() =>
    context.store.save('watch', {
      ...watch,
      fails,
      error: reason,
      next: getTomorrow(now),
      last: now,
      state: isBroken ? 'broken' : watch.state,
    }),
  );

  if (isBroken) {
    removePriceNotice(context, watchId);

    await addNotice(context, {
      key: getNoticeKey(watchId, 'broken'),
      kind: 'deal',
      title: 'A price can no longer be followed',
      body: `${watch.title}: ${reason.replace(/\.$/, '')}. Komoda tried ${TRIES} times.`,
      link: LINK,
    });
  }
}

function withNewPrice(watch: Watch, page: ProductPage & { price: number }, now: number): Watch {
  const currency = page.currency ?? watch.currency;
  const isSameCurrency = watch.currency === undefined || watch.currency === currency;
  const history = isSameCurrency ? (watch.prices ?? []) : [];
  const low = isSameCurrency ? watch.low : undefined;

  return {
    ...watch,
    title: page.title.slice(0, 120) || watch.title,
    price: page.price,
    currency,
    low: Math.min(low ?? page.price, page.price),
    prices:
      history.at(-1)?.price === page.price
        ? history
        : [...history, { at: now, price: page.price }].slice(-60),
    last: now,
    next: getTomorrow(now),
    state: 'on',
    error: undefined,
    fails: undefined,
    inStock: page.inStock,
  };
}

function getLastAnnouncedPrice(prices: { price: number }[]) {
  return prices
    .map(entry => entry.price)
    .reduce((said, price) => (price <= said * A_REAL_DROP ? price : said));
}

function getNewsAbout(before: Watch, after: Watch, now: number) {
  const { title, currency } = after;
  const price = after.price!;
  const isSameCurrency = before.currency === undefined || before.currency === currency;
  const was = isSameCurrency ? before.price : undefined;
  const low = isSameCurrency ? before.low : undefined;

  if (before.inStock === false && after.inStock === true) {
    return {
      key: `back:${toDayKey(now)}`,
      title: before.size ? `Size ${before.size} is back` : 'Back in stock',
      body: `${title}, ${formatPrice(price, currency)}.`,
    };
  }

  if (after.inStock === false) {
    return null;
  }

  const isFirstLook = before.last === undefined || was === undefined;

  if (before.target !== undefined) {
    const isNews = price <= before.target && (isFirstLook || was! > before.target);
    const drop = was !== undefined && was > price ? `. It was ${formatPrice(was, currency)}` : '';

    return isNews
      ? {
          key: `target:${price}`,
          title: `Down to ${formatPrice(price, currency)}`,
          body: `${title} is at the price you wanted${drop}.`,
        }
      : null;
  }

  if (isFirstLook || low === undefined || price >= low) {
    return null;
  }

  const said = before.prices?.length ? getLastAnnouncedPrice(before.prices) : low;

  if (price <= said * A_REAL_DROP) {
    return {
      key: `low:${price}`,
      title: `Down to ${formatPrice(price, currency)}`,
      body: `${title} was ${formatPrice(Math.max(was, said), currency)}. This is the lowest since you started watching.`,
    };
  }

  return null;
}

export async function checkWatch(context: AppContext, watchId: string) {
  const { store } = context;
  const asked = stillOn(context, watchId);
  if (!asked) {
    return;
  }

  const now = Date.now();
  let page: Awaited<ReturnType<typeof readPriced>>;

  try {
    page = await readPriced(context, asked);
  } catch (error) {
    return noteFailure(context, watchId, (error as Error).message);
  }

  const image = asked.image ?? (await copyPicture(context, page.images));
  const before = stillOn(context, watchId);

  if (!before) {
    if (!asked.image) {
      deletePicture(context, { image });
    }

    return;
  }

  const after = { ...withNewPrice(before, page, now), image };
  store.change(() => store.save('watch', after));
  const news = getNewsAbout(before, after, now);

  const isDearer =
    (before.currency ?? after.currency) === after.currency &&
    before.price !== undefined &&
    page.price > before.price;
  if (news || page.inStock === false || isDearer) {
    removePriceNotice(context, watchId);
  }

  if (news) {
    await addNotice(
      context,
      {
        key: getNoticeKey(watchId, news.key),
        kind: 'deal',
        title: news.title,
        body: news.body,
        link: LINK,
        due: now + 14 * DAY,
      },
      { push: true },
    );
  }
}
