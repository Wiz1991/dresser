import { AppError } from '../../../domain/app-error.ts';
import {
  applyWording,
  getOriginalWording,
  needsWording,
  WORDED,
} from '../../../domain/clothes/wording.ts';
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

const toWord = (item: Garment, language: Language): ToWord => ({
  type: item.type,
  ...Object.fromEntries(
    WORDED.filter(fact => needsWording(item, fact, language)).map(fact => [
      fact,
      getOriginalWording(item, fact),
    ]),
  ),
});

function rewordItem<Some extends Garment>(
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

export async function nameDraft(context: AppContext, draftId: string): Promise<void> {
  const { store, log } = context;
  const { language } = store.getSettings();
  const asked = store.get('draft', draftId)?.item;
  if (!asked || !hasAI(context) || !isForeign(asked, language)) {
    return;
  }

  try {
    const [words] = await nameGarments(context, [toWord(asked, language)], language);

    store.change(() => {
      const draft = store.get('draft', draftId);
      if (draft) {
        store.save('draft', { ...draft, item: rewordItem(draft.item, asked, words, language) });
      }
    });
  } catch (error) {
    log.info({ code: (error as AppError).code }, 'names stay in the language of the shop for now');
  }
}

interface Waiting {
  kind: 'item' | 'draft';
  id: string;
  item: Garment;
}

const getWaiting = (store: Store): Waiting[] => {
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

  const work = runAfterChanges(
    context,
    'item.words',
    () => hasAI(context) && getWaiting(store).length > 0,
  );
};

async function wordAll(context: AppContext, isClosing: () => boolean) {
  const { store } = context;
  const tried = new Set<string>();

  while (!isClosing()) {
    const { language } = store.getSettings();
    const batch = getWaiting(store)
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
        return;
      }

      words = garments;
    }

    store.change(() => {
      for (const [index, { kind, id, item }] of batch.entries()) {
        save(store, kind, id, now => rewordItem(now, item, words[index], language));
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
