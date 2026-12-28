// The studio photo: one good picture of the person that every try-on starts from. Made only when they ask, as often as they like, and used once they choose it.
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import { isStudioPhoto, STUDIO_POSES, type StudioPose } from '../../../domain/photos/studio.ts';
import type { BodyPhoto, BodySide, TryOn } from '../../../domain/types.ts';
import { toPublicTryOn } from '../../ai/abilities.ts';
import { createPicture, getTryOnModel, hasPictures, type Shot } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import type { PictureOrders } from './picture-orders.ts';
import { prepareReferencePhoto } from './reference-photo.ts';
import { framePhoto } from './try-on/person-photo.ts';
import { studioPrompt } from './try-on/studio.prompt.ts';
import { NOT_YET, requireAdult } from './try-on.ts';

const RATIO = 2 / 3;
const NO_FACE = () =>
  new AppError(409, 'no_face', 'Add a close photo of your face first, so that it stays yours.');

const Order = z.object({ pose: z.enum(STUDIO_POSES).default('relaxed') });

type ById = { Params: { id: string } };

export function registerStudioPhotos(context: AppContext) {
  const { app, store } = context;
  app.post('/api/body/studio', async req => {
    const { pose } = Order.parse(req.body ?? {});
    return { data: toPublicTryOn(await orderStudioPhoto(context, pose)) };
  });
  app.post<ById>('/api/body/studio/:id/choose', async req => {
    const made = store.getOrFail('tryon', req.params.id);
    if (!isStudioPhoto(made) || made.state !== 'ready' || !made.media) {
      throw new AppError(409, 'not_ready', 'That picture is not ready.');
    }
    return chooseStudioPhoto(context, made.media);
  });
}

function chooseStudioPhoto({ store }: AppContext, picture: string) {
  return store.change(() => {
    for (const old of store.getAll('bodyphoto')) {
      if (old.kind === 'studio') {
        store.delete('bodyphoto', old.id);
      }
    }
    return store.save('bodyphoto', {
      id: picture,
      kind: 'studio',
      at: Date.now(),
    } satisfies BodyPhoto);
  }, 'Studio photo changed');
}

/* ---------- asked for by the person ---------- */
const getPhoto = ({ store }: AppContext, side: BodySide) =>
  store
    .getAll('bodyphoto')
    .filter(photo => photo.kind === side)
    .sort((one, other) => other.at - one.at)[0];

async function orderStudioPhoto(context: AppContext, pose: StudioPose): Promise<TryOn> {
  const { store, jobs } = context;
  requireAdult(context);
  if (!hasPictures()) {
    throw NOT_YET.key();
  }
  const front = getPhoto(context, 'front');
  if (!front) {
    throw NOT_YET.photo();
  }
  if (!getPhoto(context, 'face')) {
    throw NO_FACE();
  }
  const busy = store
    .getAll('tryon')
    .find(tryOn => isStudioPhoto(tryOn) && tryOn.state === 'working');
  if (busy) {
    return busy;
  }
  const order = store.change(() =>
    store.save('tryon', {
      id: createId('t'),
      ids: [],
      photo: front.id,
      state: 'working',
      step: 'Waiting to start',
      model: getTryOnModel().id,
      created: Date.now(),
    }),
  ).data!;
  jobs.add('tryon', { id: order.id, pose }, { key: 'tryon:' + order.id, at: 1 });
  return order;
}

/* ---------- making it ---------- */
/** Nothing is checked by the app: pose and light are meant to differ, and whether it is them only the person can say. */
export async function makeStudioPhoto(
  context: AppContext,
  orders: PictureOrders,
  order: TryOn,
  pose?: StudioPose,
) {
  requireAdult(context);
  const front = context.store.get('bodyphoto', order.photo);
  const face = getPhoto(context, 'face');
  if (!front) {
    throw new AppError(409, 'no_photo', 'The photo of you is gone. Add one, then try again.');
  }
  if (!face) {
    throw NO_FACE();
  }
  orders.step(order.id, 'Making your studio photo');
  const turned = getPhoto(context, 'side') ?? getPhoto(context, 'threequarter');
  const { image: person } = await framePhoto(await context.media.read(front.id));
  const closeups = await Promise.all(
    [face, ...(turned ? [turned] : [])].map(async photo =>
      prepareReferencePhoto(await context.media.read(photo.id)),
    ),
  );
  const shot: Shot = {
    what: 'tryon',
    prompt: studioPrompt(context.store.getSettings().body ?? {}, {
      side: turned && 3,
      pose,
    }),
    images: [person, ...closeups],
    ratio: RATIO,
  };
  const model = getTryOnModel();
  const made = await createPicture(context, model, shot, orders.book(order.id), 'try');
  orders.finish(order.id, { state: 'ready', media: made, model: model.id });
}
