import type { Item, TryOn } from '../../../domain/types.ts';
import { getTryOnModel } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { COLOUR_CHECK } from './worn-colour.ts';

function getLastOne(
  context: AppContext,
  items: Item[],
  { deal, photo }: Pick<TryOn, 'deal' | 'photo'>,
) {
  const ids = items.map(item => item.id).join();

  return context.store
    .getAll('tryon')
    .filter(tryOn => tryOn.state === 'ready')
    .filter(tryOn =>
      deal ? tryOn.deal === deal : !tryOn.deal && tryOn.photo === photo && tryOn.ids.join() === ids,
    )
    .sort((a, b) => b.created - a.created)[0];
}

export function pickModel(
  context: AppContext,
  items: Item[],
  order: Pick<TryOn, 'deal' | 'photo'>,
) {
  const last = getLastOne(context, items, order);
  const lostColour = last?.checks?.some(check => check.name === COLOUR_CHECK && !check.ok);
  return getTryOnModel({ quick: !!order.deal, avoid: lostColour ? last.model : undefined });
}
