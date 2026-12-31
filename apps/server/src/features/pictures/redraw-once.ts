import { inArray } from 'drizzle-orm';
import { hasPictures } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { runAsUser } from '../../current-user.ts';
import { items } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { getOwnPhoto } from '../capture/draft-cutout.ts';

const ITEMS = ['iVeF_i0-JJj4O', 'ikL5p_Z_VH3l8'];

const getRedrawnKey = (itemId: string) => `redrawn:${itemId}`;

export const isRedrawn = (store: Store, itemId: string) => !!store.getValue(getRedrawnKey(itemId));

export function redrawOnce(context: AppContext, itemIds: string[] = ITEMS) {
  const found = context.store.db
    .select({ id: items.id, userId: items.userId })
    .from(items)
    .where(inArray(items.id, itemIds))
    .all();

  for (const { id, userId } of found) {
    const isOrdered = runAsUser(userId, () => order(context, id));
    context.log.info({ item: id, isOrdered }, 'product picture ordered again by the server');
  }
}

function order(context: AppContext, itemId: string): boolean {
  const { store, jobs } = context;
  const hasPhoto = !!getOwnPhoto(store.get('item', itemId)?.photos);

  if (!hasPhoto || !hasPictures(context) || !store.markHandled(`redraw-details:${itemId}`)) {
    return false;
  }

  store.setValue(getRedrawnKey(itemId), true);
  jobs.add('flatlay', { itemId }, { key: `flatlay:${itemId}` });
  return true;
}
