// Which picture model makes a try-on.
import type { Item, TryOn } from '../../../domain/types.ts';
import { getTryOnModel } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { COLOUR_CHECK } from './worn-colour.ts';

/** The newest finished picture of the same clothes on the same photo, or of the same find. */
function lastOne(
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

/** When the last picture lost the colour of a garment, asking again goes to another model: the same one tends to repeat it. */
export function pickModel(
  context: AppContext,
  items: Item[],
  order: Pick<TryOn, 'deal' | 'photo'>,
) {
  const last = lastOne(context, items, order);
  const lostColour = last?.checks?.some(check => check.name === COLOUR_CHECK && !check.ok);
  return getTryOnModel({ quick: !!order.deal, avoid: lostColour ? last.model : undefined });
}
