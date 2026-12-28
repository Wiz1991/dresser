// Recreated flat lays, body photos and try-on. Pictures are proposals: the real photo is never replaced or removed by any of this.

import { type MultipartFile } from '@fastify/multipart';
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import { type BodyPhoto, type TryOn } from '../../../domain/types.ts';
import type { FeatureModule } from '../../context.ts';
import { type AppContext, type Req } from '../../context.ts';
import { registerFlatLays } from './flat-lays.ts';
import { createPictureOrders } from './picture-orders.ts';
import { registerStudioPhotos } from './studio-photo.ts';
import { photoProblems } from './try-on/body-photo.ts';
import { requireAdult } from './try-on.ts';
import { deleteTryOn, registerTryOns } from './try-ons.ts';

// Upkeep: deleted pictures really go once they can no longer be brought back by undo, and work that lost its job is not left spinning.

const MINUTE = 6e4;
/** Undo lasts ten minutes. */
const UNDO = 10 * MINUTE;
/** A job that is really under way is in the queue long before this. */
const LOST_AFTER = 2 * MINUTE;

export async function deleteUnusedOrders(context: AppContext, now = Date.now()) {
  const queued = new Set(
    context.jobs
      .getOpenJobs('flatlay', 'tryon')
      .map(({ kind, payload }) => `${kind}:${payload.itemId ?? payload.id}`),
  );
  tidyFlatLays(context, queued, now);
  tidyTryOns(context, queued, now);
  await removeUnused(context, now);
}

function tidyFlatLays({ store, jobs }: AppContext, queued: Set<string>, now: number) {
  const unkept = new Set(store.getUntrackedItems().map(item => item.id));
  for (const { id, itemId, state, created } of store.getAll('flatlay')) {
    const isOrphan = !unkept.has(itemId) && !store.get('item', itemId);
    const key = 'flatlay:' + itemId;
    if (isOrphan && created < now - UNDO) {
      store.change(() => store.delete('flatlay', id));
    } else if (state === 'working' && created < now - LOST_AFTER && !queued.has(key)) {
      jobs.add('flatlay', { itemId }, { key });
    }
  }
}

function tidyTryOns(context: AppContext, queued: Set<string>, now: number) {
  for (const { id, state, created } of context.store.getAll('tryon')) {
    const key = 'tryon:' + id;
    if (state === 'working' && created < now - LOST_AFTER && !queued.has(key)) {
      context.jobs.add('tryon', { id }, { key });
    }
  }
  for (const tryOn of context.store.getAll('tryon')) {
    if (tryOn.state !== 'working' && isFindGone(context, tryOn, now)) {
      deleteTryOn(context, tryOn);
    }
  }
}

/** The picture of a discarded find goes once undo has run out; the find itself and its shop picture stay. */
function isFindGone({ store }: AppContext, { deal, created }: TryOn, now: number) {
  if (!deal) {
    return false;
  }
  const outOfUndo = now - UNDO - MINUTE;
  const find = store.get('deal', deal);
  if (!find) {
    return created < outOfUndo;
  }
  return find.state === 'hidden' && (find.discarded ?? 0) < outOfUndo;
}

async function removeUnused({ store, media }: AppContext, now: number) {
  const old = media.getOldRows(now - UNDO, ['flat', 'tryon', 'body', 'raw']);
  if (!old.length) {
    return;
  }
  const used = store.getPictureReferences([], now);
  for (const picture of old) {
    if (!used.includes(picture)) {
      await media.remove(picture);
    }
  }
}

// Photos of the person, for try-ons.

const Kind = z.enum(['front', 'threequarter', 'side', 'back', 'face']);

const unreadable = () =>
  new AppError(
    415,
    'bad_image',
    'That file is not a picture this app can read. JPEG, PNG and WebP work.',
  );

function bodyPhotos(context: AppContext) {
  const { app, store, media } = context;
  app.post('/api/body/photos', async req => {
    requireAdult(context);
    const { picture, field, kind } = await receivePhoto(req);
    const problems = await photoProblems(picture, kind).catch(() => {
      throw unreadable();
    });
    if (problems.length && field('anyway') !== '1') {
      throw new AppError(422, 'photo_check', problems.join(' '));
    }
    const { id } = await media.save(picture, 'body', { max: 3000 });
    const saved = store.change(() => {
      for (const old of store.getAll('bodyphoto')) {
        if (old.kind === kind) {
          store.delete('bodyphoto', old.id);
        }
      }
      return store.save('bodyphoto', { id, kind, at: Date.now() } satisfies BodyPhoto);
    }, 'Photo added');
    return { ...saved, notes: problems };
  });
  app.delete<{ Params: { id: string } }>('/api/body/photos/:id', async req => {
    const { id } = store.getOrFail('bodyphoto', req.params.id);
    return store.change(() => {
      store.delete('bodyphoto', id);
    }, 'Photo deleted');
  });
}

async function receivePhoto(req: Req) {
  const file: MultipartFile | undefined = await req.file();
  if (!file) {
    throw new AppError(400, 'no_file', 'Choose a photo first.');
  }
  const picture = await file.toBuffer();
  const field = (name: string) => (file.fields[name] as { value?: unknown } | undefined)?.value;
  return { picture, field, kind: Kind.parse(field('kind') ?? 'front') };
}

const TIDY_EVERY = 5 * 60_000;
const FIRST_TIDY = 20_000;

export const pictureRoutes: FeatureModule = context => {
  registerFlatLays(context, createPictureOrders(context, 'flatlay'));
  bodyPhotos(context);
  registerStudioPhotos(context);
  registerTryOns(context, createPictureOrders(context, 'tryon'));
  context.jobs.schedule(TIDY_EVERY, () => deleteUnusedOrders(context), FIRST_TIDY);
};
