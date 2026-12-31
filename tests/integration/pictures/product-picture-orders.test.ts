import type { PictureCall } from '@komoda/domain/types.ts';
import { drawIfNeeded } from '@komoda/server/features/capture/order-product-picture.ts';
import { orderRequestedPictures } from '@komoda/server/features/pictures/requested-pictures.ts';
import { expect, test } from 'vitest';
import { type Odd } from '../../fakes/pictures.ts';
import {
  add,
  call,
  cloud,
  f,
  flat,
  judgedAs,
  LOST_BUTTON,
  NO_POCKET,
  queued,
  r,
  SAME,
  state,
} from '../../fixtures/picture-app.ts';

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
    cloud.storage.database.prepare("select count(*) n from media where kind='flat'").get(),
  ).toEqual({ n: 0 });
});

test('a picture that is ready is not ordered again after a restart', async () => {
  const flatLay = await flat(await add('tee'));

  cloud.storage.database.prepare("update jobs set state='queued', tries=1, run_at=1").run();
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
