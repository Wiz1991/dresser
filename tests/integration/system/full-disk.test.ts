import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runAsUser } from '../../../server/current-user.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';
import { CLOTHES } from '../../fixtures/nothing-on.ts';
import { pairTablet } from '../../fixtures/tablet.ts';

const DAY = 864e5;
const { whiteTee, whiteShirt } = CLOTHES;
let dresser: TestDresser;

beforeEach(async () => {
  dresser = await startDresser({ sample: true });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await dresser.close();
});

const limitDatabase = () => {
  const { $client: database } = dresser.server.store.db;
  database.pragma(`max_page_count = ${database.pragma('page_count', { simple: true })}`);
};

const refuseWrites = () => {
  const { db } = dresser.server.store;

  const refuse = () => {
    throw Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' });
  };

  const spies = (['insert', 'update', 'delete'] as const).map(write =>
    vi.spyOn(db, write).mockImplementation(refuse as never),
  );

  return () => {
    for (const spy of spies) {
      spy.mockRestore();
    }
  };
};

it('says that the disk is full, and saves all of a change or nothing', async () => {
  const { items } = await dresser.state();
  limitDatabase();
  const ids = items.map(item => item.id);
  const answers = [];

  for (const letter of 'abcdefghij') {
    answers.push(await dresser.post('/api/items/bulk', { ids, tag: letter.repeat(40) }));
  }

  const refused = answers.filter(answer => answer.status !== 200);
  expect(refused.length).toBeGreaterThan(0);

  for (const { status, body } of refused) {
    expect(status).toBe(507);
    expect(body.error).toMatch(/disk of the server is full. Nothing was saved/);
  }

  const tagged = (await dresser.state()).items.map(item => item.tags.filter(tag => tag[39]));
  expect(new Set(tagged.map(tags => tags.join())).size).toBe(1);
  expect(tagged[0]).toHaveLength(answers.length - refused.length);
});

it('leaves no file of a photo that could not be noted', async () => {
  const photo = await sharp({
    create: { width: 90, height: 90, channels: 3, background: '#26304f' },
  })
    .jpeg()
    .toBuffer();

  refuseWrites();

  const answer = await dresser.upload('/api/media', [
    { name: 'a.jpg', type: 'image/jpeg', data: photo },
  ]);

  expect(answer.status).toBe(507);
  const folder = join(dresser.dir, 'u', 'owner', 'media');
  expect(existsSync(folder) ? readdirSync(folder) : []).toEqual([]);
});

it('still shows the clothes on phones and tablets that were signed in days ago', async () => {
  const tablet = await pairTablet(dresser);
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3 * DAY });
  refuseWrites();

  expect((await dresser.get('/api/state')).status).toBe(200);

  const onTablet = await dresser.call('GET', '/api/state', undefined, { cookie: tablet.cookie });
  expect(onTablet.status).toBe(200);
});

it('leaves work waiting until there is room again', async () => {
  const { jobs } = dresser.server;
  const done: string[] = [];

  jobs.on('test.work', async ({ id }: { id: string }) => {
    done.push(id);
  });

  runAsUser('owner', () => jobs.add('test.work', { id: whiteTee }));
  const makeRoom = refuseWrites();
  jobs.startWhenThereIsRoom();
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(done).toEqual([]);

  makeRoom();
  await jobs.waitUntilIdle(20_000);
  expect(done).toEqual([whiteTee]);
});

it('does not do work twice when only its end could not be noted', async () => {
  const { jobs } = dresser.server;
  let count = 0;
  let makeRoom = () => {};

  jobs.on('test.work', async () => {
    count++;
    makeRoom = refuseWrites();
  });

  jobs.start();
  runAsUser('owner', () => jobs.add('test.work', { id: whiteShirt }));
  await vi.waitFor(() => expect(count).toBe(1));
  await new Promise(resolve => setTimeout(resolve, 100));

  makeRoom();
  await jobs.waitUntilIdle(20_000);
  expect(count).toBe(1);
});
