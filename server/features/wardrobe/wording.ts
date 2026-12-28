// Names and colours in the language of the person. Shops, labels and orders write them in their own.
// A garment that is being read gets them before it is shown (`wordDraft`). The job `item.words` does the rest: garments from orders, those from before, and all of them when the language changes.

import {
  applyWording,
  getOriginalWording,
  needsWording,
  WORDED,
} from '../../../domain/clothes/wording.ts';
import { AppError } from '../../../domain/fail.ts';
import type { Language } from '../../../domain/languages.ts';
import type { Item } from '../../../domain/types.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext, FeatureModule } from '../../context.ts';
import type { Store } from '../../database/store/store.ts';
import { runAfterChanges } from '../../jobs/after-changes.ts';
import { nameGarments, type ToWord } from './namer.agent.ts';

const AT_ONCE = 30;

type Garment = Partial<Item>;
const isForeign = (item: Garment, language: Language) =>
  WORDED.some(fact => needsWording(item, fact, language));

/** Only what has to be translated, as the shop wrote it. */
const toWord = (item: Garment, language: Language): ToWord => ({
  type: item.type,
  ...Object.fromEntries(
    WORDED.filter(fact => needsWording(item, fact, language)).map(fact => [
      fact,
      getOriginalWording(item, fact),
    ]),
  ),
});

/** `asked`: the garment as it was when the model was asked. What has changed since then stays. */
function reworded<Some extends Garment>(
  now: Some,
  asked: Garment,
  words: ToWord,
  language: Language,
): Some {
  let item = now;
  for (const fact of WORDED) {
    const text = words[fact];
    if (text && now[fact] === asked[fact] && needsWording(now, fact, language)) {
      item = applyWording(item, fact, text, language);
    }
  }
  return item;
}

/** For a draft that is being read. Never fails: without a model the words of the shop stay. */
export async function nameDraft(context: AppContext, draftId: string): Promise<void> {
  const { store, log } = context;
  const { language } = store.getSettings();
  const asked = store.get('draft', draftId)?.item;
  if (!asked || !hasAI() || !isForeign(asked, language)) {
    return;
  }
  try {
    const [words] = await nameGarments(context, [toWord(asked, language)], language);
    store.change(() => {
      const draft = store.get('draft', draftId);
      if (draft) {
        store.save('draft', { ...draft, item: reworded(draft.item, asked, words, language) });
      }
    });
  } catch (error) {
    log.info({ code: (error as AppError).code }, 'names stay in the language of the shop for now');
  }
}

/* ---------- everything else ---------- */
interface Waiting {
  kind: 'item' | 'draft';
  id: string;
  item: Garment;
}
/** A draft that is still being read is left to whoever reads it. */
const waiting = (store: Store): Waiting[] => {
  const { language } = store.getSettings();
  return [
    ...store.getAll('item').map(item => ({ kind: 'item' as const, id: item.id, item })),
    ...store
      .getAll('draft')
      .filter(({ state }) => state === 'ready')
      .map(({ id, item }) => ({ kind: 'draft' as const, id, item })),
  ].filter(({ item }) => isForeign(item, language));
};

export const registerNaming: FeatureModule = context => {
  const { app, store, jobs } = context;
  let isClosing = false;
  app.addHook('onClose', async () => {
    isClosing = true;
  });
  jobs.on('item.words', () => wordAll(context, () => isClosing), {
    lane: 'look',
    tries: 3,
    dead: () => work.pause(),
  });
  const work = runAfterChanges(context, 'item.words', () => hasAI() && waiting(store).length > 0);
};

/** Every garment is tried once in a run. */
async function wordAll(context: AppContext, isClosing: () => boolean) {
  const { store } = context;
  const tried = new Set<string>();
  while (!isClosing()) {
    const { language } = store.getSettings();
    const batch = waiting(store)
      .filter(({ id }) => !tried.has(id))
      .slice(0, AT_ONCE);
    if (!batch.length) {
      return;
    }
    for (const { id } of batch) {
      tried.add(id);
    }
    const garments = batch.map(({ item }) => toWord(item, language));
    let words: ToWord[];
    try {
      words = await nameGarments(context, garments, language);
    } catch (error) {
      if (!(error instanceof AppError) || error.code === 'ai_down') {
        throw error;
      }
      if (error.code !== 'unreadable') {
        return; // no money left or no model: later is soon enough
      }
      // asking again would cost the same and bring the same
      words = garments;
    }
    store.change(() => {
      for (const [index, { kind, id, item }] of batch.entries()) {
        save(store, kind, id, now => reworded(now, item, words[index], language));
      }
    });
  }
}

function save(
  store: Store,
  kind: Waiting['kind'],
  id: string,
  change: <Some extends Garment>(item: Some) => Some,
) {
  if (kind === 'item') {
    const item = store.get('item', id);
    if (item) {
      store.save('item', change(item));
    }
    return;
  }
  const draft = store.get('draft', id);
  if (draft) {
    store.save('draft', { ...draft, item: change(draft.item) });
  }
}
