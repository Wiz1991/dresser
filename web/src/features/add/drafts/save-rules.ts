import type { Draft, Item } from '../../../../../domain/types.ts';
import { listDoubts } from './draft-doubts.ts';
import { findTwin } from './find-twin.ts';

export const isSaveable = (draft: Draft, item: Partial<Item>) =>
  draft.state === 'ready' && !draft.candidates?.length && !!item.type;

export const isComplete = (draft: Draft, item: Partial<Item>) =>
  isSaveable(draft, item) && !!item.name && !listDoubts(draft, item).length;

export function findReasonNotToSave(
  draft: Draft,
  item: Partial<Item>,
  owned: Item[],
): string | null {
  const notes = (draft.notes ?? []).join(' ');
  if (/\b(return|returned|refund|refunded|sent back|cancelled)\b/i.test(notes)) {
    return /cancel/i.test(notes) ? 'Cancelled' : 'Returned';
  }
  if (draft.state === 'failed') {
    return 'Failed';
  }
  if (/not (be )?(clothing|clothes|something to wear)/i.test(notes)) {
    return 'Not clothing';
  }
  if (!item.type) {
    return 'No type';
  }

  return findTwin(item, owned)?.sure ? 'Duplicate' : null;
}

export const isBought = (draft: Draft) => draft.from === 'mail' || draft.from === 'receipt';

export const isReadyToSave = (draft: Draft, item: Partial<Item>, owned: Item[]) =>
  isSaveable(draft, item) &&
  !findReasonNotToSave(draft, item, owned) &&
  (isBought(draft) ? !!item.name : isComplete(draft, item));
