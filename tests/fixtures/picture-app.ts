import type { FlatLay, Item, State, TryOn } from '@komoda/domain/types.ts';
import type { AppContext } from '@komoda/server/context.ts';
import { afterEach, beforeEach, expect } from 'vitest';
import { type Call, type FakeAI, startFakeAI } from '../fakes/ai.ts';
import { figure, type Look, shirt } from '../fakes/drawn.ts';
import { type FakePictures, startFakePictures } from '../fakes/pictures.ts';
import { type Cloud, connectCloud } from './cloud.ts';
import { signIn } from './session.ts';

export let r: AppContext;
export let cloud: Cloud;
export let cookie = '';
export let f: FakePictures;
let claude: FakeAI | undefined;

const VARS = [
  'AI_MODEL',
  'AI_API_KEY',
  'AI_BASE_URL',
  'IMAGE_PROVIDER',
  'IMAGE_MODEL',
  'OPENROUTER_BASE_URL',
  'OPENROUTER_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
];

export const start = async () => {
  const { buildApp } = await import('@komoda/server/app.ts');
  const { wardrobeRoutes } = await import('@komoda/server/features/wardrobe/wardrobe.routes.ts');
  const { pictureRoutes } = await import('@komoda/server/features/pictures/pictures.routes.ts');

  r = await buildApp({
    storage: cloud.storage,
    quiet: true,
    modules: [wardrobeRoutes, pictureRoutes],
  });
};

export const call = async (method: any, url: string, body?: unknown, c = cookie) => {
  const x = await r.app.inject({
    method,
    url,
    headers: { 'x-dresser': '1', ...(c && { cookie: c }) },
    ...(body !== undefined && { payload: body as any }),
  });

  let j: any = null;

  try {
    j = x.json();
  } catch {}

  return { status: x.statusCode, body: j, headers: x.headers };
};

export const state = async () => (await call('GET', '/api/state')).body as State;

beforeEach(async () => {
  cloud = connectCloud();

  for (const value of VARS) {
    delete process.env[value];
  }

  f = await startFakePictures();
  Object.assign(process.env, f.env);
  await start();
  cookie = await signIn(r);
  r.jobs.start();
});

afterEach(async () => {
  await r.app.close();
  await r.jobs.stop();
  await f.close();
  await claude?.close();
  claude = undefined;

  for (const value of VARS) {
    delete process.env[value];
  }
});

export const add = async (type: Item['type'], look: Look = {}, more: Partial<Item> = {}) => {
  const cut = await r.media.save(await shirt({ noise: 6, shade: 0.08, ...look }), 'cut');
  const front = await r.media.save(await shirt({ ground: '#b9b2a4', ...look }), 'photo');

  const it = {
    id: r.store.getAll('item').length + type,
    type,
    name: type,
    brand: '',
    colour: 'Navy',
    hex: '#2f4a78',
    pattern: 'plain',
    texture: 'jersey',
    size: 'M',
    comp: [],
    tags: [],
    status: 'ready',
    wears: 0,
    total: 0,
    photos: { front: front.id, cut: cut.id },
    src: {},
    created: 1,
    updated: 1,
    ...more,
  } as Item;

  r.store.change(() => r.store.save('item', it));
  return it;
};

export const upload = (
  buf: Buffer,
  kind = 'front',
  extra: Record<string, string> = {},
  url = '/api/body/photos',
) => {
  const b = '----x';
  const part = (n: string, value: string) =>
    `--${b}\r\ncontent-disposition: form-data; name="${n}"\r\n\r\n${value}\r\n`;

  const payload = Buffer.concat([
    Buffer.from(
      [part('kind', kind), ...Object.entries(extra).map(([key, value]) => part(key, value))].join(
        '',
      ) +
        `--${b}\r\ncontent-disposition: form-data; name="file"; filename="a.jpg"\r\ncontent-type: image/jpeg\r\n\r\n`,
    ),
    buf,
    Buffer.from(`\r\n--${b}--\r\n`),
  ]);

  return r.app.inject({
    method: 'POST',
    url,
    headers: { cookie, 'x-dresser': '1', 'content-type': `multipart/form-data; boundary=${b}` },
    payload,
  });
};

export const me = async () => {
  r.store.change(() =>
    r.store.setSettings({ adultConfirmed: true, body: { height: 180, chest: 98, waist: 82 } }),
  );

  const x = await upload(await figure());
  expect(x.statusCode, x.body).toBe(200);
  return x.json().data.id as string;
};

export const flat = async (it: Item) => {
  const x = await call('POST', `/api/items/${it.id}/flatlay`);
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  await r.jobs.waitUntilIdle();
  return r.store.getAll('flatlay').find(flatLay => flatLay.itemId === it.id) as FlatLay;
};

export const wear = async (ids: string[]) => {
  const x = await call('POST', '/api/tryon', { ids });
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  await r.jobs.waitUntilIdle();
  return r.store.get('tryon', x.body.data.id) as TryOn;
};

export const queued = () =>
  cloud.storage.database.prepare("update jobs set run_at=1 where state='queued'").run();

export const startJudge = async (judge: (question: Call) => unknown) => {
  claude = await startFakeAI({ judge });
  process.env.ANTHROPIC_BASE_URL = claude.url;
  process.env.ANTHROPIC_API_KEY = 'fake';
};

export const judgedAs = (
  ...answers: { seen: object[]; differences: object[]; overall: string }[]
) =>
  startJudge(({ text }) => {
    if (text.includes('worn: true')) {
      return { worn: false };
    }
    if (!text.includes('computer-made')) {
      return { details: ['Round collar'] };
    }

    return answers.length > 1 ? answers.shift() : answers[0];
  });

export const SAME = { seen: [], differences: [], overall: 'same' };

export const NO_POCKET = {
  seen: [],
  differences: [{ what: 'The chest pocket is missing.', weight: 'big' }],
  overall: 'different',
};

export const LOST_BUTTON = {
  seen: [],
  differences: [{ what: 'One button is missing', weight: 'big' }],
  overall: 'close',
};
