import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { signIn } from '../../fixtures/session.ts';

let ip = 1;

async function rig(o: { sample?: boolean; jobs?: boolean } = {}) {
  const { startFakeAI } = await import('../../fakes/ai.ts');
  const { startFakePictures } = await import('../../fakes/pictures.ts');
  const { startFakePrices } = await import('../../fakes/prices.ts');
  const claude = await startFakeAI();
  const f = await startFakePictures();
  const shop = await startFakePrices();
  const dir = mkdtempSync(join(tmpdir(), 'dresser-'));
  let cookie = '';

  Object.assign(process.env, f.env, {
    ANTHROPIC_BASE_URL: claude.url,
    DRESSER_ALLOW_PRIVATE_FETCH: '1',
  });

  const x: any = { claude, f, shop, dir };

  x.start = async () => {
    const { buildApp } = await import('../../../server/app.ts');
    const { MODULES: m } = await import('../../../server/features/index.ts');

    x.context = await buildApp({
      db: join(dir, 'dresser.db'),
      dir,
      quiet: true,
      modules: [m.core, m.deals, m.images, m.style, m.system],
    });
  };

  x.call = async (method: any, url: string, body?: unknown, ck = cookie) => {
    const a = await x.context.app.inject({
      method,
      url,
      remoteAddress: `10.${(ip >> 16) & 255}.${(ip >> 8) & 255}.${ip++ & 255}`,
      headers: { 'x-dresser': '1', ...(ck && { cookie: ck }) },
      ...(body !== undefined && { payload: body }),
    });

    return {
      status: a.statusCode,
      body: a.headers['content-type']?.toString().includes('json') ? a.json() : a.body,
      headers: a.headers,
    };
  };

  await x.start();
  cookie = await signIn(x.context);
  x.cookie = cookie;

  if (o.sample !== false) {
    await x.call('POST', '/api/sample');
  }

  process.env.ANTHROPIC_API_KEY = 'fake';

  if (o.jobs) {
    x.context.jobs.start();
  }

  x.state = async () => (await x.call('GET', '/api/state')).body;
  x.item = (i: string) => x.context.store.get('item', i);

  x.me = async () => {
    const { figure } = await import('../../fakes/drawn.ts');
    const m = await x.context.media.save(await figure(), 'body', { max: 3000 });

    x.context.store.change(() => {
      x.context.store.setSettings({ adultConfirmed: true });
      x.context.store.save('bodyphoto', { id: m.id, kind: 'front', at: Date.now() });
    });

    return m.id;
  };

  x.stop = async () => {
    await x.context.app.close();
    await x.context.jobs.stop();
  };

  x.close = async () => {
    await x.stop();
    await claude.close();
    await f.close();
    await shop.close();
    rmSync(dir, { recursive: true, force: true });
  };

  return x;
}

let x: any;
const { shirt } = await import('../../fakes/drawn.ts');

afterEach(async () => {
  await x.close();
});

const deal = async (id: string, more = {}) => {
  const m = await x.context.media.save(await shirt(), 'shop');
  const now = Date.now();

  x.context.store.change(() =>
    x.context.store.save('deal', {
      id,
      title: 'Navy crew neck tee',
      shop: 'Shop',
      url: 'https://shop.example/p/' + id,
      price: 20,
      currency: 'GBP',
      size: 'M',
      checked: now,
      found: now,
      why: '',
      state: 'new',
      verified: true,
      image: m.id,
      ...more,
    }),
  );
};

test('the server stops while a picture is drawn: it is not ordered again', async () => {
  x = await rig({ jobs: true });
  await x.me();
  await deal('d1');
  x.f.slow = 1200;
  const id = (await x.call('POST', '/api/deals/d1/tryon')).body.data.id;

  for (
    let i = 0;
    i < 200 && x.context.store.get('tryon', id)?.calls?.[0]?.state !== 'sending';
    i++
  ) {
    await new Promise(o => setTimeout(o, 20));
  }

  const calls = x.context.store.get('tryon', id).calls;
  await x.context.jobs.waitUntilIdle();

  x.context.store.change(() =>
    x.context.store.save('tryon', {
      ...x.context.store.get('tryon', id),
      state: 'working',
      media: undefined,
      calls,
    }),
  );

  const orders = x.f.orders.length;
  x.context.jobs.add('tryon', { id }, { key: 'again' });
  await x.context.jobs.waitUntilIdle();

  expect(x.context.store.get('tryon', id)).toMatchObject({
    state: 'failed',
    error: expect.stringMatching(/not ordered again/),
  });

  expect(x.f.orders).toHaveLength(orders);
});

test('throwing away a new picture keeps the ready one', async () => {
  x = await rig({ jobs: true });
  await x.me();
  await deal('d1');
  const a = (await x.call('POST', '/api/deals/d1/tryon')).body.data.id;
  await x.context.jobs.waitUntilIdle();
  x.f.slow = 1500;
  const b = (await x.call('POST', '/api/deals/d1/tryon')).body.data.id;

  for (let i = 0; i < 200 && x.f.seen.length < 2; i++) {
    await new Promise(o => setTimeout(o, 30));
  }

  await x.call('DELETE', '/api/tryon/' + b);
  await x.context.jobs.waitUntilIdle();
  expect(x.context.store.get('tryon', a)).toBeTruthy();
});

test('a flat lay started again right after a cancel works', async () => {
  x = await rig({ jobs: true, sample: false });
  const cut = await x.context.media.save(await shirt({ noise: 6, shade: 0.08 }), 'cut');

  x.context.store.change(() =>
    x.context.store.save('item', {
      id: 'i1',
      type: 'tee',
      name: 'tee',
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
      photos: { cut: cut.id },
      src: {},
      created: 1,
      updated: 1,
    }),
  );

  x.f.slow = 1000;
  const a = (await x.call('POST', '/api/items/i1/flatlay')).body.data.id;

  for (let i = 0; i < 200 && !x.f.seen.length; i++) {
    await new Promise(o => setTimeout(o, 30));
  }

  await x.call('DELETE', '/api/flatlays/' + a);
  const b = (await x.call('POST', '/api/items/i1/flatlay')).body.data.id;
  await x.context.jobs.waitUntilIdle();
  expect(x.context.store.get('flatlay', b)?.error).toBeUndefined();
  expect(x.context.store.get('flatlay', b)?.state).toBe('ready');
});
