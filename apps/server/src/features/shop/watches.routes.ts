import { removeTrackingParameters } from '@komoda/documents/product-pages/product-address.ts';
import { getShopByUrl } from '@komoda/documents/product-pages/shops.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import type { Watch } from '@komoda/domain/types.ts';
import { HIGHEST_PRICE } from '@komoda/domain/words/price-words.ts';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { isLocalName, isPrivateAllowed } from '../../http/network-address.ts';
import { removePriceNotice } from './price-watch.ts';

const MOST_WATCHES = 100;
const size = z.string().trim().max(40);
const target = z.number().finite().positive().max(HIGHEST_PRICE);

const NewWatch = z.object({
  url: z.string().trim().max(2000),
  size: size.nullish(),
  target: target.nullish(),
});

const WatchChange = z
  .object({ size: size.nullable(), target: target.nullable(), state: z.enum(['on', 'off']) })
  .partial();

const startAgain = (watch: Watch, requested?: number | null): Watch => ({
  ...watch,
  state: 'on',
  ...(requested != null && { target: requested }),
  fails: undefined,
  error: undefined,
});

function getChanged(watch: Watch, change: z.infer<typeof WatchChange>): Watch {
  return {
    ...watch,
    ...(change.size !== undefined && { size: change.size || undefined, inStock: undefined }),
    ...(change.target !== undefined && { target: change.target ?? undefined }),
    ...(change.state && { state: change.state, fails: undefined, error: undefined }),
  };
}

export function watchPrice(context: AppContext, body: z.infer<typeof NewWatch>) {
  const { store, jobs } = context;
  const url = removeTrackingParameters(
    /^[a-z]+:/i.test(body.url) ? body.url : `https://${body.url}`,
  );
  if (!isPrivateAllowed() && isLocalName(new URL(url).hostname)) {
    throw new AppError(400, 'bad_url', 'This isn’t a web address.');
  }

  const all = store.getAll('watch');
  const existing = all.find(x => x.url === url && (x.size ?? '') === (body.size || ''));
  if (!existing && all.length >= MOST_WATCHES) {
    throw new AppError(409, 'full', 'You already have 100 price alerts. Remove one first.');
  }

  const deal = store.getAll('deal').find(x => x.url === url);

  const watch: Watch = existing
    ? startAgain(existing, body.target)
    : {
        id: createId('w'),
        url,
        title: deal?.title ?? `Something from ${getShopByUrl(new URL(url).hostname).name}`,
        state: 'on',
        created: Date.now(),
        ...(body.size && { size: body.size }),
        ...(body.target != null && { target: body.target }),
      };

  const result = store.change(() => {
    store.save('watch', watch);

    if (deal) {
      const state = deal.state === 'new' ? 'saved' : deal.state;
      store.save('deal', { ...deal, watchId: watch.id, state });
    }

    return watch;
  }, 'Price alert on');

  jobs.add('watch.check', { id: watch.id });
  return result;
}

export function watchRoutes(context: AppContext) {
  const { app, store, jobs } = context;
  const checkNow = (watch: Watch) => jobs.add('watch.check', { id: watch.id });

  app.post('/api/watches', async request => watchPrice(context, NewWatch.parse(request.body)));

  app.patch<{ Params: { id: string } }>('/api/watches/:id', async request => {
    const change = WatchChange.parse(request.body);

    const result = store.change(
      () => store.save('watch', getChanged(store.getOrFail('watch', request.params.id), change)),
      change.state === 'off' ? 'Stopped' : 'Changed',
    );

    const watch = result.data!;
    if (change.state === 'on' || (change.size !== undefined && watch.state === 'on')) {
      checkNow(watch);
    }

    return result;
  });

  app.delete<{ Params: { id: string } }>('/api/watches/:id', async request => {
    const { id: watchId } = request.params;

    const result = store.change(() => {
      store.getOrFail('watch', watchId);
      store.delete('watch', watchId);

      store
        .getAll('deal')
        .filter(deal => deal.watchId === watchId)
        .forEach(deal => store.save('deal', { ...deal, watchId: undefined }));
    }, 'Price alert removed');

    removePriceNotice(context, watchId);
    return result;
  });
}
