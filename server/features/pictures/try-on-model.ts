import { PRODUCT_ID } from '../../../domain/photos/tried-product.ts';
import type { Item, TryOn } from '../../../domain/types.ts';
import { getTryOnModel } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { COLOUR_CHECK } from './worn-colour.ts';

const joinIds = (ids: string[]) => [...ids].sort().join();

const getWornIds = ({ ids, product }: TryOn) => joinIds(product ? [...ids, PRODUCT_ID] : ids);

function getLastOne(
  context: AppContext,
  items: Item[],
  { product, photo }: Pick<TryOn, 'product' | 'photo'>,
) {
  const ids = joinIds(items.map(item => item.id));

  return context.store
    .getAll('tryon')
    .filter(tryOn => tryOn.state === 'ready')
    .filter(
      tryOn =>
        tryOn.photo === photo &&
        tryOn.product?.photos?.shop === product?.photos?.shop &&
        getWornIds(tryOn) === ids,
    )
    .sort((a, b) => b.created - a.created)[0];
}

export function pickModel(
  context: AppContext,
  items: Item[],
  order: Pick<TryOn, 'product' | 'photo'>,
) {
  const last = getLastOne(context, items, order);
  const lostColour = last?.checks?.some(check => check.name === COLOUR_CHECK && !check.ok);
  return getTryOnModel({ quick: !!order.product, avoid: lostColour ? last.model : undefined });
}
