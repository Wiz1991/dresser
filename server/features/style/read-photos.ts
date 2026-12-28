// What somebody looks like, read from their own photos: skin, hair and eyes from the selfie, build from the one of their front. Only when they ask.
// A model finds the places and names the build; the colours are measured in the picture. What the person changed by hand is never replaced.
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { BodyPhoto, Build, Look } from '../../../domain/types.ts';
import { askAI } from '../../ai/ask.ts';
import type { AppContext } from '../../context.ts';
import { readPicture } from '../shop/finds/style-from-pictures.ts';
import { findSpots, measureColours } from './colours-in-photo.ts';

const BUILDS = ['slim', 'average', 'athletic', 'broad', 'full'] as const;
const BuildReply = z.object({ build: z.enum(BUILDS).nullable() });
const NAME_BUILD =
  'You help a tailor choose cuts. Name the build of the person in the picture, as clothes have to follow it. Say nothing else about them, and never judge.';

type Colouring = Pick<Look, 'skin' | 'hair' | 'eyes' | 'bald'>;

const getPhoto = (context: AppContext, kind: BodyPhoto['kind']) =>
  context.store.getAll('bodyphoto').find(photo => photo.kind === kind);

async function openPhoto(context: AppContext, photo: BodyPhoto): Promise<Buffer> {
  const picture = await readPicture(context, photo.id);
  if (!picture) {
    throw new AppError(422, 'bad_photo', 'One of your photos cannot be opened. Take it again.');
  }
  return picture;
}

async function readColouring(context: AppContext, selfie: BodyPhoto): Promise<Colouring> {
  const picture = await openPhoto(context, selfie);
  const { at, bald } = await findSpots(context, picture);
  return { ...(await measureColours(picture, at)), ...(bald && { bald }) };
}

async function readBuild(context: AppContext, front: BodyPhoto): Promise<Build> {
  const { build } = await askAI(context, {
    what: 'style:build',
    system: NAME_BUILD,
    images: [await openPhoto(context, front)],
    text: 'slim, average, athletic (shoulders clearly wider than the waist), broad (solid all over) or full (rounder at the waist). null when the clothes or the pose hide it.',
    schema: BuildReply,
    maxTokens: 1500,
  });
  if (!build) {
    throw new AppError(
      422,
      'no_build',
      'Your build is hard to see in the front photo. Take one in closer-fitting clothes.',
    );
  }
  return build;
}

/** What was read, on top of what is known. Everything the person set themselves stays. */
function withReading(look: Look, colouring: Colouring | undefined, build?: Build): Look {
  const isOpen = (part: 'skin' | 'hair' | 'eyes' | 'build') =>
    look.src?.[part] === 'photo' ||
    (look[part] === undefined && !(part === 'hair' && look.bald && look.src?.hair !== 'photo'));
  const next: Look = { ...look, src: { ...look.src } };
  for (const part of ['skin', 'hair', 'eyes'] as const) {
    if (colouring?.[part] && isOpen(part)) {
      next[part] = colouring[part];
      next.src![part] = 'photo';
    }
  }
  if (colouring && isOpen('hair')) {
    next.bald = colouring.bald;
    if (colouring.bald) {
      next.hair = undefined;
      next.src!.hair = 'photo';
    }
  }
  if (build && isOpen('build')) {
    next.build = build;
    next.src!.build = 'photo';
  }
  return next;
}

const isComplete = ({ skin, eyes, hair, bald, build }: Look) =>
  !!(skin && eyes && (hair || bald) && build);

/** The photos that were read already, also when something could not be seen in them. */
const READ_PHOTOS = 'photos:read';
const CANNOT_BE_SEEN = ['no_face', 'no_build'];

/** Before advice: reads only photos that were never read, and only while something is missing. Asking about the same photo again costs money and finds nothing new. */
export async function readNewPhotos(context: AppContext): Promise<void> {
  const { store } = context;
  const isNew = (photo?: BodyPhoto) =>
    photo && !store.getValue<string[]>(READ_PHOTOS)?.includes(photo.id) ? photo : undefined;
  const selfie = isNew(getPhoto(context, 'face'));
  const front = isNew(getPhoto(context, 'front'));
  if ((selfie || front) && !isComplete(store.getSettings().look)) {
    await readThese(context, selfie, front);
  }
}

/** Reads both photos at once and saves what was found. `problem` says what one of them did not show; when nothing was found at all, it fails. */
export async function readPhotos(context: AppContext) {
  const selfie = getPhoto(context, 'face');
  const front = getPhoto(context, 'front');
  if (!selfie && !front) {
    throw new AppError(409, 'no_photo', 'Take a selfie and a photo of your front first.');
  }
  return readThese(context, selfie, front);
}

async function readThese(context: AppContext, selfie?: BodyPhoto, front?: BodyPhoto) {
  const { store } = context;
  const [colouring, build] = await Promise.allSettled([
    selfie && readColouring(context, selfie),
    front && readBuild(context, front),
  ]);
  const found = {
    colouring: colouring.status === 'fulfilled' ? colouring.value : undefined,
    build: build.status === 'fulfilled' ? build.value : undefined,
  };
  const isAnswered = (result: PromiseSettledResult<unknown>) =>
    result.status === 'fulfilled' ||
    (result.reason instanceof AppError && CANNOT_BE_SEEN.includes(result.reason.code));
  const answered = [
    selfie && isAnswered(colouring) && selfie.id,
    front && isAnswered(build) && front.id,
  ].filter(id => !!id);
  const others = store
    .getAll('bodyphoto')
    .map(({ id }) => id)
    .filter(id => store.getValue<string[]>(READ_PHOTOS)?.includes(id) && !answered.includes(id));
  store.setValue(READ_PHOTOS, [...others, ...answered]);
  const errors = [colouring, build].flatMap(result =>
    result.status === 'rejected' ? [result.reason] : [],
  );
  const unexpected = errors.find(error => !(error instanceof AppError));
  if (unexpected || (errors.length && !found.colouring && !found.build)) {
    throw unexpected ?? errors[0];
  }
  const saved = store.change(() => {
    const { look } = store.getSettings();
    store.setSettings({ look: withReading(look, found.colouring, found.build) });
  }, 'Read');
  return { ...saved, data: { problem: (errors[0] as AppError | undefined)?.message } };
}
