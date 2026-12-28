// Clothes that are not owned yet: finds from a search, and prices being watched.

import { DAY, HOUR } from '../../../domain/time.ts';
import { type Deal } from '../../../domain/types.ts';
import type { FeatureModule } from '../../context.ts';
import { type AppContext } from '../../context.ts';
import { addNotice, removeNotice } from '../notifications/notifications.ts';
import { findClothes, RUNNING } from './finds/finds.agent.ts';
import { findsRoutes } from './finds.routes.ts';
import { checkWatch } from './price-watch.ts';
import { deletePicture, isGone, type ProductPage, readProductPage } from './product-page.ts';
import { watchRoutes } from './watches.routes.ts';

// Work in the background: a search somebody asked for, and the daily look at prices. Nothing here starts a search, because a search costs money.

// Once a day: is a find still there, in this size, at this price? Old finds make room for new ones.

const KEEP = 21 * DAY;
const MOST_PAGES = 15;

function removeFind(context: AppContext, deal: Deal) {
  context.store.change(() => {
    deletePicture(context, deal);
    context.store.delete('deal', deal.id);
  });
}

/** The find with what its page says now. */
function withPage(deal: Deal, page: ProductPage, now: number): Deal {
  const price = page.currency === deal.currency ? page.price : undefined;
  const priceConfirmed = price !== undefined;
  return {
    ...deal,
    checked: now,
    inStock: page.inStock,
    priceConfirmed,
    verified: priceConfirmed && page.inStock === true,
    price: price ?? deal.price,
    was: price !== undefined && page.was && page.was > price ? page.was : undefined,
  };
}

async function recheckFind(context: AppContext, asked: Deal) {
  const { store } = context;
  const now = Date.now();
  let page: ProductPage;
  try {
    page = await readProductPage(context, asked.url, asked.size);
  } catch (error) {
    const deal = store.get('deal', asked.id);
    if (deal && isGone(error) && deal.state === 'new') {
      removeFind(context, deal);
    } else if (deal) {
      store.save('deal', { ...deal, checked: now, verified: false, priceConfirmed: false });
    }
    return;
  }
  const deal = store.get('deal', asked.id);
  if (!deal || deal.state !== asked.state) {
    return; // changed by the person in the meantime
  }
  if (page.inStock === false && deal.state === 'new') {
    removeFind(context, deal);
    return;
  }
  store.change(() => store.save('deal', withPage(deal, page, now)));
}

const aMoment = () => new Promise(done => setTimeout(done, 1500 + Math.random() * 2500));

/** Discarded finds are left alone: they are kept for good, and never read again. */
export async function recheckFinds(context: AppContext) {
  const now = Date.now();
  const all = context.store.getAll('deal');
  const isOld = (deal: Deal) => deal.state === 'new' && (deal.found ?? deal.checked) < now - KEEP;
  all.filter(isOld).forEach(deal => removeFind(context, deal));
  const due = all
    .filter(deal => !isOld(deal) && (deal.state === 'new' || deal.state === 'saved'))
    .filter(deal => deal.checked < now - 20 * HOUR)
    .sort((a, b) => a.checked - b.checked)
    .slice(0, MOST_PAGES);
  for (const deal of due) {
    await recheckFind(context, deal);
    if (!process.env.VITEST) {
      await aMoment();
    }
  }
}

const CHECKED = 'deals:checked';
const MINUTE = 60_000;

interface SearchJob {
  /** Asked for by a person. */
  manual?: boolean;
  askedAt?: number;
  only?: string;
}

function onSearch(context: AppContext) {
  // Its own lane: a search takes minutes, and a photo that someone is waiting for must not stand behind it.
  context.jobs.on(
    'deals.run',
    async ({ manual, only, askedAt }: SearchJob) => {
      if (!manual) {
        return; // queued by a version that searched by itself
      }
      await findClothes(context, { only, askedAt });
    },
    {
      tries: 2,
      retryOn: ['ai_down'],
      lane: 'deals',
      dead: (_job: SearchJob, reason) => {
        removeNotice(context, RUNNING);
        addNotice(context, {
          key: 'deals',
          kind: 'deal',
          title: 'The search did not finish',
          body: reason,
          link: '#wardrobe-wanted',
        }).catch(() => {});
      },
    },
  );
}

function queueDailyChecks({ store, jobs }: AppContext) {
  const now = Date.now();
  if (now - (store.getValue<number>(CHECKED) ?? 0) > 22 * HOUR && store.getAll('deal').length) {
    store.setValue(CHECKED, now);
    jobs.add('deals.check', {}, { key: 'deals.check' });
  }
  for (const watch of store.getAll('watch')) {
    if (watch.state === 'on' && (watch.next ?? 0) <= now) {
      // at no fixed minute, so that shops are not all asked at once
      const at = now + Math.random() * 20 * MINUTE;
      jobs.add('watch.check', { id: watch.id }, { key: `watch:${watch.id}`, at });
    }
  }
}

function shopJobs(context: AppContext) {
  onSearch(context);
  context.jobs.on('deals.check', () => recheckFinds(context), { tries: 1, lane: 'deals' });
  context.jobs.on('watch.check', ({ id }: { id: string }) => checkWatch(context, id), {
    tries: 1,
    lane: 'net',
  });
  context.jobs.schedule(HOUR, () => queueDailyChecks(context), 15_000);
}

export const shopRoutes: FeatureModule = context => {
  shopJobs(context);
  findsRoutes(context);
  watchRoutes(context);
};
