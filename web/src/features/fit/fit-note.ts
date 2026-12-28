import { getSlot } from '../../../../domain/clothes/kinds.ts';
import type { Item, State } from '../../../../domain/types.ts';
import { type Judged, judgeFit } from '../../lib/fitcheck/judge.ts';
import { canCheckFit, findReference } from '../../lib/fitcheck/reference.ts';

type Wardrobe = Pick<State, 'items' | 'settings'>;

interface FitNote {
  k: Judged['k'];
  text: string;
}

const findUsualSize = (item: Item, { settings }: Wardrobe) =>
  settings.sizes[item.type] || settings.sizes[getSlot(item)];

const simplifySize = (size: string) => size.trim().toUpperCase().replace(/\s/g, '');

export function describeFit(item: Item, state: Wardrobe): FitNote {
  if (canCheckFit(item)) {
    const judged = judgeFit(item, state.settings.body, findReference(state, item));
    if (judged.k !== 'unknown') {
      return { k: judged.k, text: `${judged.text}, measured` };
    }
  }

  const usualSize = findUsualSize(item, state);

  if (!item.size) {
    return { k: 'unknown', text: 'Fit unknown' };
  }
  if (!usualSize) {
    return { k: 'unknown', text: `${item.size}, fit unknown` };
  }
  if (simplifySize(usualSize) === simplifySize(item.size)) {
    return { k: 'ok', text: `${item.size}, your usual size` };
  }

  return { k: 'unknown', text: `${item.size}, you usually wear ${usualSize}` };
}
