import { type Day, getDay } from '../../../domain/day/day.ts';
import { CARE, createSampleWardrobe, MACHINE } from '../../../domain/sample.ts';
import type { Item, Settings } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import type { Kinds } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { getMachine, saveMachine } from '../laundry/machine.ts';

type SampleKind = 'plan' | 'trip' | 'outfit';

export function addSampleRoutes(context: AppContext) {
  const { app, store } = context;
  const day = getDay(store);

  app.post('/api/sample', async () =>
    store.change(() => {
      const { items, plans, trips, outfits, settings } = createSampleWardrobe();
      const hadSample = store.getAll('item').some(item => item.sample);
      deleteUnkept(store);
      addItems(store, items);
      addMissing(store, 'plan', plans);
      addMissing(store, 'trip', trips);
      addMissing(store, 'outfit', outfits);

      if (!getMachine(context)) {
        saveMachine(context, 'machine', { ...MACHINE, at: Date.now() });
      }
      if (!hadSample) {
        settleIn(store, day, settings);
      }
    }, 'Sample wardrobe added'),
  );

  app.delete('/api/sample', async () =>
    store.change(() => {
      const deleted = new Set<string>();

      for (const item of [...store.getAll('item'), ...store.getUntrackedItems()]) {
        if (item.sample) {
          store.delete('item', item.id);
          deleted.add(item.id);
        }
      }

      for (const kind of ['plan', 'trip', 'outfit'] as const) {
        deleteSamples(store, kind);
      }

      day.forget(deleted);

      if (getMachine(context)?.sample) {
        saveMachine(context, 'machine', null);
      }

      const { homeSet, body } = store.getSettings();
      const left = new Set(store.getAll('item').map(item => item.id));

      store.setSettings({
        homeSet: homeSet.filter(itemId => left.has(itemId)),
        body: getOwnBody(body, left),
      });

      store.setValue('day', null);
      store.setValue('again', null);
    }, 'Sample removed'),
  );
}

function deleteUnkept(store: Store) {
  for (const item of store.getUntrackedItems()) {
    if (item.sample) {
      store.delete('item', item.id);
    }
  }
}

function addItems(store: Store, items: Item[]) {
  for (const item of items) {
    const existing = store.get('item', item.id);

    if (!existing) {
      store.save('item', item);
    } else if (existing.sample && !existing.care && CARE[item.id]) {
      store.save('item', {
        ...existing,
        care: item.care,
        src: { ...existing.src, care: item.src.care },
      });
    }
  }
}

function addMissing<K extends SampleKind>(store: Store, kind: K, things: Kinds[K][]) {
  for (const thing of things) {
    if (!store.get(kind, thing.id)) {
      store.save(kind, thing);
    }
  }
}

function deleteSamples(store: Store, kind: SampleKind) {
  for (const thing of store.getAll(kind)) {
    if (thing.id.startsWith('sample-')) {
      store.delete(kind, thing.id);
    }
  }
}

function settleIn(store: Store, day: Day, settings: Partial<Settings>) {
  const { body } = store.getSettings();
  const { refs: _refs, ...measurements } = body;

  store.setSettings({
    ...settings,
    ...(Object.keys(measurements).length && { body }),
    onboarded: true,
  });

  if (!day.current(day.today())) {
    day.home();
  }
}

function getOwnBody({ refs, ...body }: Settings['body'], left: Set<string>): Settings['body'] {
  const { refs: _refs, ...ofSample } = createSampleWardrobe().settings.body!;
  const keptRefs = Object.fromEntries(
    Object.entries(refs ?? {}).filter(([, itemId]) => left.has(itemId)),
  );

  return {
    ...(toSorted(body) !== toSorted(ofSample) && body),
    ...(Object.keys(keptRefs).length && { refs: keptRefs }),
  };
}

const toSorted = (fields: object) => JSON.stringify(Object.entries(fields).sort());
