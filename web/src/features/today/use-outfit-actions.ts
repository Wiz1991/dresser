import { exchangePiece, getPieces, type Outfit } from '../../../../domain/outfits/outfit.ts';
import type { Item, Outing } from '../../../../domain/types.ts';
import { api } from '../../lib/api.ts';
import { useApp } from '../../lib/store.tsx';
import { showWhatIsOn } from './suggestion-session.ts';
import { type CurrentSuggestion, showAnotherOutfit } from './use-suggestion.ts';

const listIds = (outfit: Outfit) => getPieces(outfit).map(item => item.id);

/** What can be done with an outfit, on Today and on the wall. */
export function useOutfitActions(suggestion: CurrentSuggestion, close: () => void) {
  const { submitChange, showToast, getItem } = useApp();
  return {
    wear: async (items: Item[]) => {
      const { session, context, planned } = suggestion;
      const body = {
        ids: items.map(item => item.id),
        occ: context.occ,
        ...(planned && { planId: planned.plan.id }),
      };
      if (await submitChange('POST', '/api/wear', body, 'Wearing')) {
        close();
        showWhatIsOn(session);
      }
    },
    /** Another piece while out. */
    changeWorn: (
      { ids, occ: occasion, planId }: Outing,
      current: Item | undefined,
      nextId: string | null,
    ) => {
      const worn = ids.flatMap(id => getItem(id) ?? []);
      const next = nextId ? getItem(nextId) : undefined;
      const body = {
        ids: exchangePiece(worn, current, next).map(item => item.id),
        occ: occasion,
        change: true,
        ...(planId && { planId }),
      };
      return submitChange('POST', '/api/wear', body, 'Changed');
    },
    showAnother: () => {
      if (suggestion.outfit) {
        // that it was passed over is lost without a connection, and the next one shows all the same
        void api('POST', '/api/skip', { ids: listIds(suggestion.outfit) }).catch(() => {});
      }
      const message = showAnotherOutfit(suggestion);
      if (message) {
        showToast(message);
      }
    },
    cancelWearing: () => submitChange('POST', '/api/wear/cancel', undefined, 'Cancelled'),
  };
}
