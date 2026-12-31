import { AppError } from '@komoda/domain/app-error.ts';
import type { PictureCall } from '@komoda/domain/types.ts';
import { generateImage, NoImageGeneratedError } from 'ai';
import type { AppContext } from '../context.ts';
import { getPlan } from '../features/session/plan.ts';
import { Retry } from '../jobs/jobs.ts';
import type { Use } from '../server-settings.ts';
import { fetchInTurn, openRouter } from './connect.ts';
import {
  getRefusal,
  isOutOfCredit,
  isUnknownModel,
  isWrongKey,
  NOT_HERE,
  USED_UP,
} from './failures.ts';
import { giveBackTakenAt, takeUse } from './person-uses.ts';
import { createUseRecorder, getProblem } from './record-use.ts';
import { getApiKey, readEnv, runWithKeysOf } from './services.ts';

export interface Shot {
  what: 'flatlay' | 'tryon';
  prompt: string;
  images: Buffer[];
  ratio: number;
}

export interface Model {
  id: string;
  refs: number;
}

const PRODUCT: Model = { id: 'bytedance-seed/seedream-5-0-flash', refs: 14 };

const TRY_ON: Model[] = [
  { id: 'openai/gpt-image-2.5-sunburst', refs: 16 },
  { id: 'google/gemini-nano-banana-3', refs: 14 },
];

const QUICK: Model = { id: 'meta/muse-image-2', refs: 10 };

export const hasPictureService = () =>
  !!getApiKey('openrouter') &&
  (readEnv('IMAGE_PROVIDER') ?? 'openrouter').toLowerCase() === 'openrouter';

const getNamed = (): Model | undefined => {
  const id = readEnv('IMAGE_MODEL');
  return id ? { id, refs: 10 } : undefined;
};

export const getProductModel = (): Model => getNamed() ?? PRODUCT;

export function getTryOnModel({ quick, avoid }: { quick?: boolean; avoid?: string } = {}): Model {
  const models = [...(quick ? [QUICK] : []), ...TRY_ON];
  return getNamed() ?? models.find(({ id }) => !avoid?.endsWith(id))!;
}

const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9'] as const;

const getValue = (name: string) => {
  const [width, height] = name.split(':').map(Number);
  return width / height;
};

const getDistance = (name: string, ratio: number) => Math.abs(Math.log(getValue(name) / ratio));

export const getNearestSize = (ratio: number) =>
  RATIOS.reduce((best, name) =>
    getDistance(name, ratio) < getDistance(best, ratio) ? name : best,
  );

const PERSON_SIDE = 1360;

function getPixels({ what, ratio }: Shot): `${number}x${number}` {
  const short = what === 'tryon' ? PERSON_SIDE : 1024;
  const wide = Math.min(3, Math.max(1 / 3, ratio));
  const long = Math.round((short * Math.max(wide, 1 / wide)) / 16) * 16;
  return wide > 1 ? `${long}x${short}` : `${short}x${long}`;
}

type Size = Pick<Parameters<typeof generateImage>[0], 'size' | 'aspectRatio' | 'providerOptions'>;

function getSizeFor(model: Model, shot: Shot): Size {
  const isPerson = shot.what === 'tryon';

  if (/gpt-image/.test(model.id)) {
    return {
      size: getPixels(shot),
      providerOptions: { openrouter: { quality: isPerson ? 'high' : 'medium' } },
    };
  }

  const flat = /seedream|muse/.test(model.id) ? '1.5K' : '1K';

  return {
    aspectRatio: getNearestSize(shot.ratio),
    providerOptions: { openrouter: { resolution: isPerson ? '2K' : flat } },
  };
}

export interface Book {
  calls: () => PictureCall[];
  save: (call: PictureCall) => void;
  alive: () => boolean;
}

export const CANCELLED = 'Cancelled';

export class Gone extends Error {
  final = true;

  constructor() {
    super(CANCELLED);
  }
}

const isFinal = (status: number, code: string, text: string) =>
  Object.assign(new AppError(status, code, text), { final: true });

const LONGEST = 290_000;
const LONGEST_SAVE = 10 * 60_000;

export const createPicture = (context: AppContext, ...order: PictureOrder): Promise<string> =>
  runWithKeysOf(getPlan(context.store), () => orderPicture(context, ...order));

type PictureOrder = [model: Model, shot: Shot, book: Book, key: string];

async function orderPicture(
  context: AppContext,
  ...[model, shot, book, key]: PictureOrder
): Promise<string> {
  const use = shot.what === 'tryon' ? 'tryons' : 'pictures';
  const keys = [key, `${key}0`];
  const before = book.calls().find(call => keys.includes(call.key) && call.state !== 'failed');
  if (before?.state === 'done') {
    return before.media![0];
  }

  const call: PictureCall = before ?? { key, model: model.id, at: Date.now(), state: 'sending' };
  const save = (change: Partial<PictureCall>) =>
    context.store.change(() => book.save({ ...call, ...change }));

  if (before) {
    giveBackTakenAt(context.store, use, before.at);
    save({ state: 'failed' });
    throw getLostPictures('The server restarted while this picture was being made.');
  }

  if (!hasPictureService()) {
    throw isFinal(409, 'no_images', NOT_HERE);
  }
  if (!book.alive()) {
    throw new Gone();
  }

  const giveBack = reservePicture(context, use);
  save({});
  let picture: Buffer;

  try {
    picture = await draw(context, model, shot);
  } catch (error) {
    giveBack();
    save({ state: 'failed' });
    throw explain(context, model, error);
  }

  const kind = shot.what === 'tryon' ? 'tryon' : 'raw';
  const { id } = await context.media.save(picture, kind, {
    wait: LONGEST_SAVE,
  });

  save({ state: 'done', media: [id] });
  return id;
}

function reservePicture({ store, media }: AppContext, use: Use) {
  try {
    media.requireRoom();
    return takeUse(store, use);
  } catch (error) {
    throw Object.assign(error as Error, { final: true });
  }
}

const readCost = (answer?: Response): Promise<number | undefined> | undefined =>
  answer?.json().then(
    body => body.usage?.cost,
    () => undefined,
  );

async function draw(context: AppContext, model: Model, shot: Shot): Promise<Buffer> {
  const record = createUseRecorder(context, {
    what: shot.what,
    from: 'openrouter',
    model: model.id,
  });

  const started = Date.now();
  let answer: Response | undefined;

  const service = openRouter(async (...request) => {
    const response = await fetchInTurn(...request);
    answer = response.clone();
    return response;
  });

  const { image, usage } = await generateImage({
    model: service.imageModel(model.id),
    prompt: { text: shot.prompt, images: shot.images.slice(0, model.refs) },
    ...getSizeFor(model, shot),
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(LONGEST),
  }).catch(error => {
    record({ ms: Date.now() - started, problem: getProblem(error) });
    throw error;
  });

  record({
    ms: Date.now() - started,
    input: usage.inputTokens,
    output: usage.outputTokens,
    pictures: 1,
    usd: await readCost(answer),
  });

  return Buffer.from(image.uint8Array);
}

const getLostPictures = (what: string) =>
  isFinal(502, 'images_lost', `${what} Try again if you still want it.`);

const wasNeverSent = (error: unknown) => {
  const { cause, code } = error as { cause?: { code?: string }; code?: string };

  return /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT|CERT|SSL|TLS/.test(
    cause?.code ?? code ?? '',
  );
};

const GAVE_UP = [408, 502, 504, 524];

function explain(context: AppContext, model: Model, error: unknown): Error {
  if (isEmpty(error)) {
    return isFinal(422, 'images_empty', 'No picture came back. Try again, or keep the photo.');
  }

  const refused = getRefusal(error);
  const about = { model: model.id, status: refused?.status, code: refused?.code };

  if (!refused && wasNeverSent(error)) {
    context.log.warn(about, 'pictures: OpenRouter could not be reached');
    return new Retry('Pictures aren’t available right now. Trying again soon.', 30_000);
  }

  if (!refused || refused.status < 300 || GAVE_UP.includes(refused.status)) {
    context.log.warn(about, 'a picture was ordered and lost');
    return getLostPictures('The connection broke while the picture was being made.');
  }

  if (/moderation|safety|content.?policy/i.test(refused.text)) {
    context.log.warn(about, 'picture turned down');

    return isFinal(
      422,
      'images_refused',
      'The AI service refused this picture. Its rules for photos of people are strict. Try another photo.',
    );
  }

  if (isOutOfCredit(refused)) {
    context.log.error(about, 'no pictures: no credit left, or the key reached its limit');
    return isFinal(402, 'ai_used_up', USED_UP);
  }

  if (isWrongKey(refused) || isUnknownModel(refused)) {
    context.log.error(about, 'no pictures: the key or the model was not accepted');
    return isFinal(409, 'images_off', 'Not available right now.');
  }

  context.log.warn(about, 'picture refused');

  return refused.status === 429 || refused.status >= 500
    ? new Retry('Busy. Trying again soon.', 30_000)
    : isFinal(
        422,
        'images_input',
        'The AI service couldn’t use these pictures. Try a different photo.',
      );
}

const isEmpty = (error: unknown) =>
  NoImageGeneratedError.isInstance(error) ||
  (error as Error)?.name === 'AI_NoContentGeneratedError';
