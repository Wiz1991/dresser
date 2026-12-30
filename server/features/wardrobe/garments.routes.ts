import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { type Day, getDay } from '../../../domain/day/day.ts';
import { removeEmptyFields } from '../../../domain/day/patch.ts';
import type { Item } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import type { Store } from '../../database/store/store.ts';
import { isShadeChosen } from '../capture/merge-facts.ts';
import { type ItemPatch, itemPatch, optionalField } from './garment-fields.ts';
import { type ById, itemIds, MOST_PIECES, textField } from './input.ts';

const MOST_TAGS = 30;

const bulkChange = z.object({
  ids: itemIds(MOST_PIECES).min(1),
  set: itemPatch.pick({ home: true, status: true }).optional(),
  tag: textField(40).min(1).optional(),
  untag: textField(40).min(1).optional(),
  remove: z.boolean().optional(),
});

type BulkChange = z.infer<typeof bulkChange>;

export function addGarmentRoutes({ app, store }: AppContext) {
  const day = getDay(store);

  app.post('/api/items', async request => {
    const fields = itemPatch.parse(request.body);
    if (!fields.type || !fields.name) {
      throw new AppError(400, 'invalid', 'Give it a name and a type.');
    }

    return store.change(
      () => day.save({ ...optionalField(), ...(removeEmptyFields(fields) as Partial<Item>) }),
      'Added',
    );
  });

  app.patch<ById>('/api/items/:id', async request => {
    const patch = itemPatch.parse(request.body);

    return store.change(() => {
      const item = day.settle(store.getOrFail('item', request.params.id));
      return day.save(withPatch(item, patch));
    }, 'Saved');
  });

  app.delete<ById>('/api/items/:id', async request =>
    store.change(() => {
      const item = store.getOrFail('item', request.params.id);
      store.delete('item', item.id);
      day.forget(new Set([item.id]));
    }, 'Deleted'),
  );

  app.post('/api/items/bulk', async request => {
    const change = bulkChange.parse(request.body);
    const count = change.ids.length === 1 ? '' : ` ${change.ids.length}`;

    return store.change(
      () => changeMany(store, day, change),
      (change.remove ? 'Deleted' : 'Saved') + count,
    );
  });

  app.post<ById>('/api/items/:id/copy', async request =>
    store.change(() => {
      const {
        last: _last,
        washAt: _washAt,
        load: _load,
        swing: _swing,
        ...item
      } = store.getOrFail('item', request.params.id);

      return day.save({
        ...item,
        id: createId('i'),
        status: 'ready',
        wears: 0,
        total: 0,
        created: Date.now(),
      });
    }, 'Added'),
  );
}

const getMainPhoto = ({ photos: { front, shop, back } }: Item) => front ?? shop ?? back;

function withPatch(item: Item, patch: ItemPatch): Item {
  const next = {
    ...item,
    ...patch,
    photos: { ...item.photos, ...patch.photos },
    src: { ...item.src, ...patch.src },
  } as Item;

  if (isShadeChosen(item, patch)) {
    next.src.colour = 'you';
  }

  for (const field of Object.keys(patch) as (keyof ItemPatch)[]) {
    if (patch[field] === null) {
      delete next[field];
    }
  }

  if (patch.photos?.flat === null) {
    delete next.photos.flat;
  }

  if (!patch.photos?.cut && getMainPhoto(next) !== getMainPhoto(item)) {
    delete next.photos.cut;
  }

  const hasNewPicture = (['front', 'shop'] as const).some(
    side => patch.photos?.[side] && patch.photos[side] !== item.photos[side],
  );

  if (hasNewPicture) {
    if (next.src.look !== 'you') {
      delete next.look;
    }

    delete next.labels;
  }

  const isSomethingElse =
    (patch.type && patch.type !== item.type) ||
    (patch.sport !== undefined && patch.sport !== !!item.sport);

  if (isSomethingElse && next.src.styles !== 'you') {
    delete next.styles;
    delete next.src.styles;
  }

  if (patch.status && patch.status !== item.status) {
    delete next.washAt;
    delete next.load;
  }

  return next;
}

function changeMany(store: Store, day: Day, { ids, set, tag, untag, remove }: BulkChange) {
  const deleted = new Set<string>();

  for (const itemId of ids) {
    const item = store.get('item', itemId);
    if (!item) {
      continue;
    }

    if (remove) {
      store.delete('item', itemId);
      deleted.add(itemId);
      continue;
    }

    const settled = day.settle(item);

    if (tag && !settled.tags.includes(tag) && settled.tags.length >= MOST_TAGS) {
      throw new AppError(
        409,
        'too_many_tags',
        `${item.name} already has ${MOST_TAGS} tags, which is the maximum. Remove one first. No tags were added.`,
      );
    }

    const tags = settled.tags.filter(one => one !== untag && one !== tag);
    const isMoved = set?.status && set.status !== item.status;

    day.save({
      ...settled,
      ...set,
      tags: tag ? [...tags, tag] : tags,
      ...(isMoved && { washAt: undefined, load: undefined }),
    });
  }

  if (deleted.size) {
    day.forget(deleted);
  }
}
