import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FlatLay, Item, PictureCall, State, TryOn } from '@komoda/domain/types.ts';
import type { AppContext } from '@komoda/server/context.ts';
import { drawIfNeeded } from '@komoda/server/features/capture/order-product-picture.ts';
import { deleteUnusedOrders } from '@komoda/server/features/pictures/pictures.routes.ts';
import { orderRequestedPictures } from '@komoda/server/features/pictures/requested-pictures.ts';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { type Call, type FakeAI, startFakeAI } from '../../fakes/ai.ts';
import { figure, type Look, shirt } from '../../fakes/drawn.ts';
import { type FakePictures, type Odd, startFakePictures } from '../../fakes/pictures.ts';
import { signIn } from '../../fixtures/session.ts';

let r: AppContext;
let dir: string;
let cookie = '';
let f: FakePictures;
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
  'PRODUCT_PICTURES_FOR',
];

const start = async (db: string) => {
  const { buildApp } = await import('@komoda/server/app.ts');
  const { wardrobeRoutes } = await import('@komoda/server/features/wardrobe/wardrobe.routes.ts');
  const { pictureRoutes } = await import('@komoda/server/features/pictures/pictures.routes.ts');
  r = await buildApp({ db, dir, quiet: true, modules: [wardrobeRoutes, pictureRoutes] });
};

const call = async (method: any, url: string, body?: unknown, c = cookie) => {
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

const state = async () => (await call('GET', '/api/state')).body as State;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dresser-'));

  for (const value of VARS) {
    delete process.env[value];
  }

  f = await startFakePictures();
  Object.assign(process.env, f.env);
  await start(join(dir, 'dresser.db'));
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

  rmSync(dir, { recursive: true, force: true });
});

const add = async (type: Item['type'], look: Look = {}, more: Partial<Item> = {}) => {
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

const upload = (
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

const me = async () => {
  r.store.change(() =>
    r.store.setSettings({ adultConfirmed: true, body: { height: 180, chest: 98, waist: 82 } }),
  );

  const x = await upload(await figure());
  expect(x.statusCode, x.body).toBe(200);
  return x.json().data.id as string;
};

const flat = async (it: Item) => {
  const x = await call('POST', `/api/items/${it.id}/flatlay`);
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  await r.jobs.waitUntilIdle();
  return r.store.getAll('flatlay').find(flatLay => flatLay.itemId === it.id) as FlatLay;
};

const wear = async (ids: string[]) => {
  const x = await call('POST', '/api/tryon', { ids });
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  await r.jobs.waitUntilIdle();
  return r.store.get('tryon', x.body.data.id) as TryOn;
};

const queued = () =>
  r.store.db.$client.prepare("update jobs set run_at=1 where state='queued'").run();

const judgedAs = async (...answers: { differences: object[]; overall: string }[]) => {
  claude = await startFakeAI({
    judge: (question: Call) => {
      if (question.text.includes('worn: true')) {
        return { worn: false };
      }

      return answers.length > 1 ? answers.shift() : answers[0];
    },
  });

  process.env.ANTHROPIC_BASE_URL = claude.url;
  process.env.ANTHROPIC_API_KEY = 'fake';
};

const SAME = { differences: [], overall: 'same' };

const NO_POCKET = {
  differences: [{ what: 'The chest pocket is missing.', weight: 'big' }],
  overall: 'different',
};

const LOST_BUTTON = {
  differences: [{ what: 'One button is missing', weight: 'big' }],
  overall: 'close',
};

test('a faithful product picture is shown at once, and the photo stays and can come back', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');

  const flatLay = await flat(tee);

  const [made] = flatLay.candidates;
  expect(flatLay).toMatchObject({ state: 'ready', candidates: [{ score: expect.any(Number) }] });
  expect(made.score).toBeGreaterThan(0.9);

  expect(r.store.get('item', tee.id)!.photos).toEqual({
    ...tee.photos,
    flat: made.media,
    shown: 'flat',
  });

  const picture = await sharp(await r.media.read(made.media)).metadata();
  expect([picture.width, picture.height, picture.hasAlpha]).toEqual([1000, 1200, true]);
  const stored = await call('POST', `/api/flatlays/${flatLay.id}/choose`, { media: null });
  expect(stored.body.data.photos).toEqual({ ...tee.photos, shown: 'front' });
});

const wornAndJudgedAs = async (...verdicts: object[]) => {
  claude = await startFakeAI({
    judge: ({ text }: Call) => {
      if (text.includes('worn: true')) {
        return { worn: true };
      }

      if (!text.includes('computer-made')) {
        return { parts: ['Round collar'] };
      }

      return verdicts.length > 1 ? verdicts.shift() : verdicts[0];
    },
  });

  process.env.ANTHROPIC_BASE_URL = claude.url;
  process.env.ANTHROPIC_API_KEY = 'fake';
};

const TAKEN_OFF = {
  person: false,
  others: false,
  parts: [{ part: 'Collar', same: true, note: null }],
  overall: 'same',
};

test('clothes worn in the photo are taken off the person, from the photo itself', async () => {
  await wornAndJudgedAs(TAKEN_OFF);
  const tee = await add('tee');
  const { front } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { front } }));

  const flatLay = await flat(tee);

  expect(f.orders).toHaveLength(1);
  expect(f.orders[0].prompt).toContain('Picture 1 is from its owner. Somebody wears');
  expect(f.orders[0].prompt).toContain('Leave out the person entirely');

  expect(r.store.get('item', tee.id)!.photos).toEqual({
    front,
    flat: flatLay.candidates[0].media,
    shown: 'flat',
  });
});

test('a picture that still shows the person is made again, and never shown', async () => {
  await wornAndJudgedAs({ ...TAKEN_OFF, person: true });
  const tee = await add('tee');

  const flatLay = await flat(tee);

  expect(f.orders).toHaveLength(2);
  expect(flatLay).toMatchObject({ state: 'failed', error: expect.stringContaining('hanger') });
  expect(r.store.get('item', tee.id)!.photos).toEqual(tee.photos);
});

test('a photo is cut out when its product picture is ordered, and that cut-out is kept', async () => {
  const tee = await add('tee');
  const { front } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { front } }));

  await flat(tee);
  const { cut } = r.store.get('item', tee.id)!.photos;
  expect((await sharp(await r.media.read(cut!)).metadata()).hasAlpha).toBe(true);

  await flat(tee);
  expect(r.store.get('item', tee.id)!.photos.cut).toBe(cut);
});

test('a new photo takes the cut-out of the old one away', async () => {
  const tee = await add('tee');
  const front = await r.media.save(await shirt({ ground: '#ffffff' }), 'photo');

  await call('PATCH', `/api/items/${tee.id}`, { photos: { back: front.id } });
  expect(r.store.get('item', tee.id)!.photos.cut).toBe(tee.photos.cut);

  await call('PATCH', `/api/items/${tee.id}`, { photos: { front: front.id } });
  expect(r.store.get('item', tee.id)!.photos.cut).toBeUndefined();
});

test('a photo of the back is not worn in place of the picture from the shop', async () => {
  await me();
  const tee = await add('tee');
  const { front } = tee.photos;
  const shop = await r.media.save(await shirt({ ground: '#ffffff' }), 'shop');
  r.store.change(() => r.store.save('item', { ...tee, photos: { shop: shop.id, back: front } }));

  expect((await wear([tee.id])).state).toBe('ready');

  expect(r.store.get('item', tee.id)!.photos.cut).toBeUndefined();
});

test('a product picture of a back that was replaced meanwhile is not shown', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const { front: back, cut } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { back } }));
  const drawShirt = f.draw;

  f.draw = async (...order) => {
    await call('PATCH', `/api/items/${tee.id}`, { photos: { back: cut } });
    return drawShirt(...order);
  };

  expect((await flat(tee)).state).toBe('ready');

  expect(r.store.get('item', tee.id)!.photos.flat).toBeUndefined();
});

test('one picture is ordered, and the photo goes along in the request itself', async () => {
  await flat(await add('tee'));

  expect(f.orders).toHaveLength(1);
  const [order] = f.orders;
  expect(order.model).toBe('bytedance-seed/seedream-5-0-flash');
  expect(order.body).toMatchObject({ n: 1, aspect_ratio: '4:5', resolution: '1.5K' });
  expect(JSON.stringify(order.body)).not.toMatch(/https?:/);
});

test('a doubtful picture is only offered, and choosing it can be undone', async () => {
  await judgedAs(LOST_BUTTON);
  const tee = await add('tee');

  const { id, candidates } = await flat(tee);

  expect((await state()).items[0].photos).toEqual(tee.photos);
  const choose = (media: string) => call('POST', `/api/flatlays/${id}/choose`, { media });
  expect((await choose('mother')).status).toBe(404);
  const chosen = await choose(candidates[0].media);
  expect(chosen.body.data.photos).toMatchObject({ flat: candidates[0].media, shown: 'flat' });
  expect(r.store.getAll('flatlay')).toHaveLength(0);
  await call('POST', '/api/undo/' + chosen.body.undo);
  expect(r.store.get('item', tee.id)!.photos).toEqual(tee.photos);
});

test('a new picture does not push out the one that is shown', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const shown = (await flat(tee)).candidates[0].media;

  const [another] = (await flat(tee)).candidates;

  expect(another.media).not.toBe(shown);
  expect(r.store.get('item', tee.id)!.photos.flat).toBe(shown);
});

test('close-up and back go along with the photo', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const { cut, front } = tee.photos;

  r.store.change(() =>
    r.store.save('item', { ...tee, photos: { ...tee.photos, texture: cut, back: front } }),
  );

  await flat(tee);

  expect(f.orders[0].images).toHaveLength(3);
  expect(f.orders[0].prompt).toMatch(/Picture 2 is a close-up.*Picture 3 shows its back/);
});

test('a picture that lost a pocket is drawn once more, with the mistake named', async () => {
  await judgedAs(NO_POCKET, SAME);

  const flatLay = await flat(await add('tee'));

  expect(f.orders).toHaveLength(2);
  expect(f.orders[1].prompt).toContain('The chest pocket is missing');
  expect(flatLay.candidates).toHaveLength(1);
  expect(flatLay.candidates[0]).toMatchObject({ score: 1 });
});

test('when the better one has to wait, the first pictures are not judged or ordered again', async () => {
  let looks = 0;

  claude = await startFakeAI({
    judge: ({ text }: Call) => {
      if (text.includes('worn: true')) {
        return { worn: false };
      }

      looks++;
      return looks <= 1 ? NO_POCKET : SAME;
    },
  });

  process.env.ANTHROPIC_BASE_URL = claude.url;
  process.env.ANTHROPIC_API_KEY = 'fake';
  const drawShirt = f.draw;

  f.draw = async (...order) => {
    if (f.orders.length === 1 && !f.odd.length) {
      f.odd.push({ status: 503 });
    }

    return drawShirt(...order);
  };

  const tee = await add('tee');

  await call('POST', `/api/items/${tee.id}/flatlay`);
  await expect.poll(() => r.store.getAll('flatlay')[0].step, { timeout: 30000 }).toMatch(/^Busy/);
  queued();
  await r.jobs.waitUntilIdle();

  const [flatLay] = r.store.getAll('flatlay');
  expect(flatLay).toMatchObject({ state: 'ready', candidates: [{ score: 1 }] });
  expect(looks).toBe(2);
  expect(f.orders).toHaveLength(2);
}, 40000);

test('a better one that was paid for and lost is not ordered again', async () => {
  await judgedAs(LOST_BUTTON);
  const drawShirt = f.draw;

  f.draw = async (...order) => {
    f.odd.push('cut');
    return drawShirt(...order);
  };

  const flatLay = await flat(await add('tee'));

  expect(flatLay).toMatchObject({ state: 'ready', candidates: [{ score: 0.5 }] });
  expect(f.orders).toHaveLength(2);
}, 40000);

test('a garment with a shop picture is never redrawn', async () => {
  const tee = await add('tee');
  const shop = tee.photos.front;
  r.store.change(() => r.store.save('item', { ...tee, photos: { ...tee.photos, shop } }));

  const asked = await call('POST', `/api/items/${tee.id}/flatlay`);
  r.jobs.add('flatlay', { itemId: tee.id });
  await r.jobs.waitUntilIdle();

  expect(asked.status).toBe(409);
  expect(f.orders).toHaveLength(0);
  expect(r.store.getAll('flatlay')).toHaveLength(0);
});

test('a garment the shop only shows on a model can still be drawn from your photo', async () => {
  const tee = await add('tee');
  const shop = tee.photos.front;
  const photos = { ...tee.photos, shop, worn: 'done' as const };
  r.store.change(() => r.store.save('item', { ...tee, photos }));

  expect((await flat(tee)).state).toBe('ready');
});

test('no product picture is ordered by itself once that is switched off', async () => {
  const tee = await add('tee');
  r.store.change(() => r.store.setSettings({ flatAuto: false }));

  drawIfNeeded(r, tee);
  await r.jobs.waitUntilIdle();

  expect(f.orders).toHaveLength(0);
  expect(r.store.getAll('flatlay')).toHaveLength(0);
});

test('a new garment gets its product picture by itself', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');

  drawIfNeeded(r, tee);
  await r.jobs.waitUntilIdle();

  expect(f.orders).toHaveLength(1);
  expect(r.store.get('item', tee.id)!.photos.shown).toBe('flat');
});

test('the server orders the product pictures it was asked for, once and no others', async () => {
  await judgedAs(SAME);
  const asked = await add('tee');
  const other = await add('shirt');
  process.env.PRODUCT_PICTURES_FOR = `${asked.id}, gone`;

  orderRequestedPictures(r);
  await r.jobs.waitUntilIdle();
  orderRequestedPictures(r);
  await r.jobs.waitUntilIdle();

  expect(f.orders).toHaveLength(1);
  expect(r.store.get('item', asked.id)!.photos.shown).toBe('flat');
  expect(r.store.get('item', other.id)!.photos.flat).toBeUndefined();
});

test('a picture that failed can be requested once more by the server', async () => {
  await judgedAs({ ...NO_POCKET, differences: [] });
  const tee = await add('tee');

  for (const request of [tee.id, `${tee.id}:2`, `${tee.id}:2`]) {
    process.env.PRODUCT_PICTURES_FOR = request;
    orderRequestedPictures(r);
    await r.jobs.waitUntilIdle();
  }

  expect(f.orders).toHaveLength(2);
});

test('a picture nobody could compare is only offered, and not drawn again', async () => {
  const tee = await add('tee');

  const flatLay = await flat(tee);

  expect(f.orders).toHaveLength(1);

  expect(flatLay.candidates).toMatchObject([
    {
      checks: expect.arrayContaining([
        expect.objectContaining({
          ok: false,
          note: expect.stringMatching(/^Couldn’t compare it/),
        }),
      ]),
    },
  ]);

  expect(r.store.get('item', tee.id)!.photos).toEqual(tee.photos);
});

test('good pictures are not drawn again', async () => {
  await judgedAs(SAME);

  const flatLay = await flat(await add('tee'));

  expect(f.orders).toHaveLength(1);
  expect(flatLay.candidates).toHaveLength(1);
});

test('when every picture is a different garment, none is offered and the reason is given', async () => {
  await judgedAs(NO_POCKET);

  const flatLay = await flat(await add('tee'));

  expect(f.orders).toHaveLength(2);
  expect(flatLay.state).toBe('failed');
  expect(flatLay.candidates).toHaveLength(0);
  expect(flatLay.error).toContain('The chest pocket is missing');
});

test('a refused second try does not lose the first pictures', async () => {
  await judgedAs(LOST_BUTTON);
  const drawShirt = f.draw;

  f.draw = async (...order) => {
    f.odd.push('content');
    return drawShirt(...order);
  };

  const flatLay = await flat(await add('tee'));

  expect(flatLay.state).toBe('ready');
  expect(flatLay.candidates.length).toBeGreaterThanOrEqual(1);
});

test('pictures of a different garment are never offered or kept', async () => {
  await judgedAs({ ...NO_POCKET, differences: [] });

  const flatLay = await flat(await add('tee'));

  expect(flatLay).toMatchObject({ state: 'failed', candidates: [] });

  expect(
    r.store.db.$client.prepare("select count(*) n from media where kind='flat'").get(),
  ).toEqual({ n: 0 });
});

test('a picture that is ready is not ordered again after a restart', async () => {
  const flatLay = await flat(await add('tee'));

  r.store.db.$client.prepare("update jobs set state='queued', tries=1, run_at=1").run();
  await r.jobs.waitUntilIdle();

  expect(f.orders).toHaveLength(1);
  expect(r.store.getAll('flatlay')).toEqual([flatLay]);
});

test('an order that broke off half way is not sent twice', async () => {
  f.odd.push('cut');
  const flatLay = await flat(await add('tee'));
  expect(flatLay.state).toBe('failed');
  expect(flatLay.error).toMatch(/Try again if you still want it/);
  expect(flatLay.error).not.toMatch(/openrouter|pay/i);
  expect(f.orders).toHaveLength(1);
});

test('an order from before 0.9.0 that still waits is given up, and not paid for again', async () => {
  const it = await add('tee');
  const call = { key: 'flat0', model: 'fal:some/model', at: Date.now(), id: 'fal-9' };

  r.store.change(() =>
    r.store.save('flatlay', {
      id: 'f1',
      itemId: it.id,
      state: 'working',
      candidates: [],
      created: Date.now(),
      calls: [{ ...call, state: 'sent' } as unknown as PictureCall],
    }),
  );

  r.jobs.add('flatlay', { itemId: it.id });
  await r.jobs.waitUntilIdle();

  const given = r.store.get('flatlay', 'f1');

  expect(given).toMatchObject({
    state: 'failed',
    error: expect.stringMatching(/Try again if you still want it/),
  });

  expect(f.orders).toHaveLength(0);
});

test.each<[string, Odd, RegExp]>([
  ['the picture is turned down', 'content', /refused this picture/],
  ['no credit is left', { status: 402 }, /^This server has used up its AI credit or limit\.$/],
  ['the model is gone', { status: 404 }, /^Not available right now\.$/],
  ['the request is not taken', { status: 400 }, /Try a different photo/],
  ['the answer is empty', 'empty', /^No picture came back/],
  ['the gateway gave up', { status: 504 }, /Try again if you still want it/],
])('it is explained when %s', async (_, odd, said) => {
  f.odd.push(odd);

  const flatLay = await flat(await add('tee'));

  expect(flatLay).toMatchObject({ state: 'failed', error: expect.stringMatching(said) });
  expect(f.asked).toHaveLength(1);
});

test('a wrong key is not explained to the person', async () => {
  process.env.OPENROUTER_API_KEY = 'bad';

  expect((await flat(await add('tee'))).error).toBe('Not available right now.');
});

test.each<[string, () => void, RegExp]>([
  ['a busy service', () => f.odd.push({ status: 503 }), /^Busy/],
  [
    'one that cannot be reached',
    () => {
      process.env.OPENROUTER_BASE_URL = 'http://127.0.0.1:59998/v1';
    },
    /Trying again soon/,
  ],
])(
  '%s is asked again later',
  async (_, breakIt, said) => {
    const tee = await add('tee');
    breakIt();
    await call('POST', `/api/items/${tee.id}/flatlay`);
    await expect.poll(() => r.store.getAll('flatlay')[0].step, { timeout: 30000 }).toMatch(said);
    Object.assign(process.env, f.env);

    queued();
    await r.jobs.waitUntilIdle();

    expect(r.store.getAll('flatlay')[0].state).toBe('ready');
    expect(f.orders).toHaveLength(1);
  },
  60000,
);

test('no key or no photo is said before anything is ordered', async () => {
  const it = await add('tee');
  const bare = await add('tee', {}, { photos: {} });
  expect((await call('POST', `/api/items/${bare.id}/flatlay`)).body.code).toBe('no_picture');
  delete process.env.OPENROUTER_API_KEY;
  expect((await call('POST', `/api/items/${it.id}/flatlay`)).body.code).toBe('no_images');
  r.store.change(() => r.store.save('item', it));

  expect((await state()).can).toEqual({
    read: false,
    chat: false,
    assistant: true,
    search: false,
    pictures: false,
    tryon: false,
    hear: false,
    speak: false,
    gmail: true,
    googleCalendar: true,
    pinterest: true,
  });

  expect(f.orders).toHaveLength(0);
});

test('asking twice orders one picture, and one that is thrown away stays away', async () => {
  f.slow = 500;
  const it = await add('tee');
  const x = await call('POST', `/api/items/${it.id}/flatlay`);
  expect((await call('POST', `/api/items/${it.id}/flatlay`)).body.data.id).toBe(x.body.data.id);
  await expect.poll(() => f.asked.length, { timeout: 30000 }).toBe(1);

  await call('DELETE', '/api/flatlays/' + x.body.data.id);
  await r.jobs.waitUntilIdle();

  expect(f.orders).toHaveLength(1);
  expect(r.store.getAll('flatlay')).toHaveLength(0);
  expect(r.store.get('item', it.id)!.photos).toEqual(it.photos);
});

test('try-on asks for confirmation first, and refuses what it should', async () => {
  const tee = await add('tee');

  expect((await call('POST', '/api/tryon', { ids: [tee.id] })).body).toMatchObject({
    code: 'confirm_adult',
  });

  expect((await upload(await figure())).json().code).toBe('confirm_adult');
  r.store.change(() => r.store.setSettings({ adultConfirmed: true }));
  expect((await call('POST', '/api/tryon', { ids: [tee.id] })).body.code).toBe('no_photo');

  const dark = await upload(
    await sharp(await figure())
      .modulate({ brightness: 0.15 })
      .jpeg()
      .toBuffer(),
  );

  expect(dark.statusCode).toBe(422);
  expect(dark.json().error).toMatch(/dark/);

  expect(
    (
      await upload(
        await sharp(await figure())
          .modulate({ brightness: 0.15 })
          .jpeg()
          .toBuffer(),
        'front',
        { anyway: '1' },
      )
    ).statusCode,
  ).toBe(200);

  await me();
  expect((await state()).bodyPhotos).toHaveLength(1);
  const no = async (it: Item) => (await call('POST', '/api/tryon', { ids: [it.id] })).body.code;
  expect(await no(await add('swimwear'))).toBe('not_tried');
  expect(await no(await add('tee', {}, { name: 'Lace bralette' }))).toBe('not_tried');

  expect(await no(await add('tee', {}, { photos: {}, art: { type: 'tee', color: '#fff' } }))).toBe(
    'no_picture',
  );

  expect(
    (await call('POST', '/api/tryon', { ids: [(await add('jeans')).id, (await add('chinos')).id] }))
      .body.code,
  ).toBe('clash');

  expect((await call('POST', '/api/tryon', { ids: [] })).status).toBe(400);
  expect(f.orders).toHaveLength(0);
});

test('one garment goes to a try-on model, and the result says what changed besides the clothes', async () => {
  const photo = await me();
  const t = await wear([(await add('tee')).id]);
  expect(t.state, t.error).toBe('ready');
  expect(t).toMatchObject({ photo, model: 'openai/gpt-image-2.5-sunburst' });

  expect(t.checks!.map(c => [c.name, c.ok])).toEqual([
    ['Colour', true],
    ['Face', true],
    ['Background', true],
    ['Body', true],
  ]);

  f.draw = async () =>
    sharp(await figure({ face: 'b', wall: '#7f9db5', top: '#2f4a78' }))
      .png()
      .toBuffer();

  const tryOn = await wear([(await add('tee')).id]);

  expect(tryOn.checks!.filter(c => !c.ok).map(c => c.name)).toEqual(
    expect.arrayContaining(['Face', 'Background']),
  );

  expect((await call('PATCH', '/api/tryon/' + t.id, { keep: true })).body.data.keep).toBe(true);
  const d = await call('DELETE', '/api/tryon/' + t.id);
  expect(r.store.get('tryon', t.id)).toBeUndefined();
  await call('POST', '/api/undo/' + d.body.undo);
  expect(r.store.get('tryon', t.id)!.keep).toBe(true);
});

test('a garment that was not cut out yet is cut out for its try-on', async () => {
  await me();
  const tee = await add('tee');
  const { front } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { front } }));

  expect(await wear([tee.id])).toMatchObject({ state: 'ready' });
  expect(r.store.get('item', tee.id)!.photos).toMatchObject({ front, cut: expect.any(String) });
});

test('an outfit goes in layers, inside out, with the calculated fit in words', async () => {
  await me();

  expect(
    (
      await upload(
        await sharp(await figure())
          .extract({ left: 200, top: 40, width: 500, height: 500 })
          .resize(900)
          .jpeg()
          .toBuffer(),
        'face',
      )
    ).statusCode,
  ).toBe(200);

  const coat = await add(
    'coat',
    { fill: '#55483a' },
    { colour: 'Brown', hex: '#55483a', fit: { chest: 56, length: 95 } },
  );

  const tee = await add('tee');
  const jeans = await add('jeans', { sleeves: false });
  const shoes = await add('sneaker', { w: 0.5 });
  const tryOn = await wear([coat.id, shoes.id, tee.id, jeans.id]);
  expect(tryOn.state, tryOn.error).toBe('ready');
  expect(tryOn.ids).toEqual([jeans.id, tee.id, coat.id, shoes.id]);
  const order = f.orders[0];
  expect(order.images).toHaveLength(6);

  expect(order.prompt).toMatch(
    /navy jeans \(picture 2\), navy t-shirt \(picture 3\), brown coat \(picture 4\), navy trainers \(picture 5\)/i,
  );

  expect(order.prompt).toMatch(/hem ends mid-thigh, 14 cm looser than the chest/);
  expect(order.prompt).toMatch(/worn open/);
  expect(order.prompt).toMatch(/Picture 6 is a close-up of the same person/);
  expect(order.body).toMatchObject({ size: '1360x2416', quality: 'high' });
});

const addFace = async () => {
  const face = await sharp(await figure())
    .extract({ left: 200, top: 40, width: 500, height: 500 })
    .resize(900)
    .jpeg()
    .toBuffer();

  expect((await upload(face, 'face')).statusCode).toBe(200);
};

const makeStudio = async (pose?: string) => {
  const x = await call('POST', '/api/body/studio', { pose });
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  await r.jobs.waitUntilIdle();
  return r.store.get('tryon', x.body.data.id) as TryOn;
};

test('a studio photo is made from the front and the face, and try-ons start from it once it is chosen', async () => {
  const front = await me();
  await addFace();

  const made = await makeStudio('walking');

  expect(made).toMatchObject({ state: 'ready', ids: [], photo: front });
  expect(f.orders[0].images).toHaveLength(2);
  expect(f.orders[0].prompt).toMatch(/fashion photo.*Picture 2 is a close-up/);
  expect(f.orders[0].prompt).toMatch(/Pose: walking/);
  const tee = await add('tee');
  expect((await wear([tee.id])).photo).toBe(front);

  const chosen = await call('POST', `/api/body/studio/${made.id}/choose`, {});

  expect(chosen.body.data).toMatchObject({ id: made.media, kind: 'studio' });
  expect((await wear([tee.id])).photo).toBe(made.media);

  await call('DELETE', '/api/tryon/' + made.id);
  await deleteUnusedOrders(r, Date.now() + 60 * 60_000);
  expect(await r.media.exists(made.media!)).toBe(true);
});

test('only one studio photo is in use, and it is never made without a face', async () => {
  await me();
  expect((await call('POST', '/api/body/studio', {})).body.code).toBe('no_face');
  await addFace();
  const [one, other] = [await makeStudio(), await makeStudio()];

  await call('POST', `/api/body/studio/${one.id}/choose`, {});
  await call('POST', `/api/body/studio/${other.id}/choose`, {});

  const inUse = r.store.getAll('bodyphoto').filter(({ kind }) => kind === 'studio');
  expect(inUse.map(({ id }) => id)).toEqual([other.media]);
  const tryOn = await wear([(await add('tee')).id]);
  expect((await call('POST', `/api/body/studio/${tryOn.id}/choose`, {})).status).toBe(409);
});

test('an own close-up of the cloth goes along, after the clothes and before the face', async () => {
  await me();
  await addFace();
  const tee = await add('tee', {}, { name: 'Oversized T-shirt' });

  r.store.change(() =>
    r.store.save('item', { ...tee, photos: { ...tee.photos, texture: tee.photos.front } }),
  );

  const tryOn = await wear([tee.id]);

  expect(tryOn.state, tryOn.error).toBe('ready');
  const [{ images, prompt }] = f.orders;
  expect(images).toHaveLength(4);
  expect(prompt).toMatch(/oversized navy t-shirt \(picture 2\)/i);
  expect(prompt).toMatch(/Picture 3 is a close-up of the cloth/);
  expect(prompt).toMatch(/Picture 4 is a close-up of the same person/);
});

test('pictures of the person are private and really go after deletion', async () => {
  const photo = await me();
  const p = await call('POST', '/api/tablets/code');
  const t = await call('POST', '/api/tablets/pair', { code: p.body.code, name: 'Hall' }, '');
  const tablet = String(t.headers['set-cookie']).split(';')[0];
  expect((await call('GET', '/media/' + photo)).status).toBe(200);
  expect((await call('GET', '/media/' + photo, undefined, tablet)).status).toBe(403);
  expect((await call('GET', '/media/' + photo, undefined, '')).status).toBe(401);
  await call('DELETE', '/api/body/photos/' + photo);
  const tidy = (now?: number) => deleteUnusedOrders(r, now);
  await tidy();
  expect(await r.media.exists(photo)).toBe(true);
  await tidy(Date.now() + 25 * 6e4);
  expect(await r.media.exists(photo)).toBe(false);
});

test('screens never hear who made a picture', async () => {
  await me();
  const tee = await add('tee');
  await flat(tee);
  await wear([tee.id]);

  const shown = await state();

  expect(shown.can).toMatchObject({ pictures: true, tryon: true });
  expect(JSON.stringify(shown)).not.toMatch(/openrouter|openai|gpt-|seedream|"calls"|"model"/i);
});

test('IMAGE_MODEL makes every picture', async () => {
  process.env.IMAGE_MODEL = 'maker/new-model';
  await me();
  const tee = await add('tee');

  await flat(tee);
  await wear([tee.id]);

  expect(f.orders.map(({ model }) => model)).toEqual(['maker/new-model', 'maker/new-model']);
  expect(f.orders[0].body).toMatchObject({ aspect_ratio: '4:5', resolution: '1K' });
});

test('a server that names another service for pictures makes none', async () => {
  process.env.IMAGE_PROVIDER = 'gemini';
  const tee = await add('tee');

  const asked = await call('POST', `/api/items/${tee.id}/flatlay`);

  expect(asked.body.code).toBe('no_images');
  expect((await state()).can).toMatchObject({ pictures: false, tryon: false });
});
