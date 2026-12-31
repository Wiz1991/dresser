import type { State } from '@komoda/domain/types.ts';
import type { AppContext } from '@komoda/server/context.ts';
import { listRuns } from '@komoda/web/src/features/laundry/loads.ts';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { connectCloud } from '../../fixtures/cloud.ts';
import { signIn } from '../../fixtures/session.ts';

let r: AppContext;
let cookie = '';

const call = async (method: any, url: string, body?: unknown) => {
  const x = await r.app.inject({
    method,
    url,
    headers: { 'x-dresser': '1', cookie },
    ...(body !== undefined && { payload: body as any }),
  });

  return { status: x.statusCode, body: x.json() };
};

const state = async (): Promise<State> => (await call('GET', '/api/state')).body;

beforeEach(async () => {
  const { buildApp } = await import('@komoda/server/app.ts');
  const { wardrobeRoutes } = await import('@komoda/server/features/wardrobe/wardrobe.routes.ts');
  r = await buildApp({ storage: connectCloud().storage, quiet: true, modules: [wardrobeRoutes] });
  cookie = await signIn(r);
});

afterEach(() => r.app.close());

test('a run is full from the end of the programme until it is emptied, and Undo fills it again', async () => {
  await call('POST', '/api/sample');
  await call('POST', '/api/laundry/start', { load: 'dark' });
  const s = await state();
  const [run] = listRuns(s);

  const later = async () => {
    const n = await state();
    return listRuns({ ...n, now: n.now + 4 * 36e5 }).find(r => r.id === run.id)!;
  };

  expect(run).toMatchObject({ k: 'washing', full: false });
  expect(await later()).toMatchObject({ k: 'drying', full: true });
  const done = await call('POST', '/api/laundry/empty', { load: run.id });
  expect(done.status).toBe(200);
  expect(await later()).toMatchObject({ k: 'drying', full: false });

  expect(
    (await state()).items.filter(i => i.status === 'washing'),
    'it still dries',
  ).toHaveLength(run.items.length);

  await call('POST', '/api/undo/' + done.body.undo);
  expect((await later()).full).toBe(true);
  expect((await call('POST', '/api/laundry/empty', { load: 'nothing' })).status).toBe(409);
});

test('a wash that is taken out before the clock says so dries from then on', async () => {
  await call('POST', '/api/sample');
  await call('POST', '/api/laundry/start', { load: 'dark', minutes: 90 });
  const [run] = listRuns(await state());
  expect((await call('POST', '/api/laundry/empty', { load: run.id })).status).toBe(200);
  const s = await state();
  expect(listRuns(s).find(r => r.id === run.id)).toMatchObject({ k: 'drying', full: false });
  expect(s.items.find(i => i.id === run.items[0].id)!.washMin).toBe(0);
});
