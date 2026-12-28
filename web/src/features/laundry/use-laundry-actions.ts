import type { Item } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

const getIds = (items: Item[]) => items.map(item => item.id);

/** Moves pieces in and out of the laundry. The word is what the toast says. */
export function useLaundryActions() {
  const { submitChange } = useApp();
  const setBasket = (items: Item[], on: boolean, word: string) =>
    submitChange('POST', '/api/laundry/basket', { ids: getIds(items), on }, word);
  return {
    putInLaundry: (items: Item[], word: string) => setBasket(items, true, word),
    takeOut: (items: Item[]) => setBasket(items, false, 'Removed'),
    putAway: (items: Item[]) =>
      submitChange('POST', '/api/laundry/dry', { ids: getIds(items) }, 'Clean'),
    emptyMachine: (runId: string) =>
      submitChange('POST', '/api/laundry/empty', { load: runId }, 'Emptied'),
  };
}
