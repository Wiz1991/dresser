import { AppError } from '../../../../domain/app-error.ts';
import type { Draft, Item } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { createId } from '../../../database/store/id.ts';

export const READY = { state: 'ready' as const, step: undefined, error: undefined };
export const UNSURE_WHEN_SEARCHED = ['name', 'type', 'colour', 'size'];

export const createDraft = (
  context: AppContext,
  details: Omit<Partial<Draft>, 'id' | 'created'> & Pick<Draft, 'from'>,
): Draft => {
  const draft: Draft = {
    state: 'working',
    item: {},
    unsure: [],
    ...details,
    id: createId('d'),
    created: Date.now(),
  };

  context.store.change(() => context.store.save('draft', draft));
  return draft;
};

export function updateDraft(
  context: AppContext,
  draftId: string,
  change: Partial<Draft> | ((draft: Draft) => Partial<Draft>),
): Draft | null {
  const draft = context.store.get('draft', draftId);
  if (!draft) {
    return null;
  }

  const changed = { ...draft, ...(typeof change === 'function' ? change(draft) : change) };
  context.store.change(() => context.store.save('draft', changed));
  return changed;
}

export function markDraftFailed(context: AppContext, draftId: string, error: string) {
  updateDraft(context, draftId, { state: 'failed', step: undefined, error });
}

export const ignoreUntracked = (error: unknown): Partial<Draft> | null =>
  error instanceof AppError && error.code === 'not_kept' ? null : {};

export const GUESSED_FACTS = ['name', 'type', 'colour'] as const;

export const getGuessedFields = (item: Partial<Item>) =>
  Object.fromEntries(
    GUESSED_FACTS.filter(fact => item[fact]).map(fact => [fact, 'guess' as const]),
  );
