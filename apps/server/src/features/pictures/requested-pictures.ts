import { inArray } from 'drizzle-orm';
import { hasPictures } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { runAsUser } from '../../current-user.ts';
import { items } from '../../database/schema/index.ts';
import { needsDrawing } from '../capture/order-product-picture.ts';

const listRequested = () =>
  (process.env.PRODUCT_PICTURES_FOR ?? '').split(/[\s,]+/).filter(Boolean);

const getItemId = (request: string) => request.split(':')[0];

export function orderRequestedPictures(context: AppContext) {
  const requested = listRequested();
  if (!requested.length) {
    return;
  }

  const found = context.store.db
    .select({ id: items.id, userId: items.userId })
    .from(items)
    .where(inArray(items.id, requested.map(getItemId)))
    .all();

  for (const { id, userId } of found) {
    const request = requested.findLast(asked => getItemId(asked) === id)!;
    const isOrdered = runAsUser(userId, () => orderOnce(context, id, request));
    context.log.info({ item: id, isOrdered }, 'product picture requested by the server');
  }
}

function orderOnce(context: AppContext, itemId: string, request: string): boolean {
  const { store, jobs } = context;
  const item = store.get('item', itemId);
  const isPossible = !!item && needsDrawing(item.photos) && hasPictures(context);

  if (!isPossible || !store.markHandled('requested-picture:' + request)) {
    return false;
  }

  jobs.add('flatlay', { itemId }, { key: 'flatlay:' + itemId });
  return true;
}
