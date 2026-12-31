import { type MultipartFile } from '@fastify/multipart';
import { AppError } from '@komoda/domain/app-error.ts';
import { type BodyPhoto } from '@komoda/domain/types.ts';
import { z } from 'zod';
import type { FeatureModule } from '../../context.ts';
import { type AppContext, type Req } from '../../context.ts';
import { requireBodyConsent } from '../session/body-consent.ts';
import { registerFlatLays } from './flat-lays.ts';
import { createPictureOrders } from './picture-orders.ts';
import { orderRequestedPictures } from './requested-pictures.ts';
import { registerStudioPhotos } from './studio-photo.ts';
import { getPhotoProblems } from './try-on/body-photo.ts';
import { requireAdult } from './try-on.ts';
import { registerTryOns } from './try-ons.ts';

const MINUTE = 6e4;
const UNDO = 10 * MINUTE;
const LOST_AFTER = 2 * MINUTE;

export async function deleteUnusedOrders(context: AppContext, now = Date.now()) {
  const queued = new Set(
    context.jobs
      .getOpenJobs('flatlay', 'tryon')
      .map(({ kind, payload }) => `${kind}:${payload.itemId ?? payload.id}`),
  );

  deleteUnusedFlatLays(context, queued, now);
  deleteUnusedTryOns(context, queued, now);
  await removeUnused(context, now);
}

function deleteUnusedFlatLays({ store, jobs }: AppContext, queued: Set<string>, now: number) {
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

function deleteUnusedTryOns(context: AppContext, queued: Set<string>, now: number) {
  for (const { id, state, created } of context.store.getAll('tryon')) {
    const key = 'tryon:' + id;
    if (state === 'working' && created < now - LOST_AFTER && !queued.has(key)) {
      context.jobs.add('tryon', { id }, { key });
    }
  }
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

const Kind = z.enum(['front', 'threequarter', 'side', 'back', 'face']);

const createUnreadableError = () =>
  new AppError(415, 'bad_image', 'Komoda can’t open this file. Use a JPEG, PNG or WebP picture.');

function bodyPhotos(context: AppContext) {
  const { app, store, media } = context;

  app.post('/api/body/photos', async req => {
    requireAdult(context);
    const { picture, field, kind } = await receivePhoto(req);
    const problems = await getPhotoProblems(picture, kind).catch(() => {
      throw createUnreadableError();
    });
    if (problems.length && field('anyway') !== '1') {
      throw new AppError(422, 'photo_check', problems.join(' '));
    }

    const { id } = await media.save(picture, 'body', { max: 3000 });

    const saved = store.change(() => {
      requireBodyConsent(store);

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
  orderRequestedPictures(context);
};
