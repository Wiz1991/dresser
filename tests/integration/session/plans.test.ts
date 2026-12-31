import { getAbilities } from '@komoda/server/ai/abilities.ts';
import { askAI } from '@komoda/server/ai/ask.ts';
import { takeUse } from '@komoda/server/ai/person-uses.ts';
import { runAsUser } from '@komoda/server/current-user.ts';
import { checkServerSettings } from '@komoda/server/server-settings.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type FakeAI, startFakeAI } from '../../fakes/ai.ts';
import { shirt } from '../../fakes/drawn.ts';
import { startGoogle } from '../../fakes/google.ts';
import { type FakePictures, startFakePictures } from '../../fakes/pictures.ts';
import { setClock } from '../../fixtures/december.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { Browser, GOOGLE_ENV } from '../../fixtures/google-browser.ts';
import { type Household, type Person, startHousehold } from '../../fixtures/household.ts';
import { startPosthog } from '../../fixtures/posthog.ts';
import { OWNER_EMAIL } from '../../fixtures/session.ts';
import { anItem, NOW } from '../../fixtures/wardrobe.ts';

const BEN = 'ben@example.com';
const A_QUESTION = { what: 'shirt', text: 'What is it?', schema: z.object({ name: z.string() }) };

const PLANS = {
  FREE_LIMITS: 'pictures:1+2, storage:500',
  PAID_LIMITS: 'readings:2+1 messages:40 pictures:20+30 tryons:3 storage:2000',
};

let posthog: Awaited<ReturnType<typeof startPosthog>>;
let ai: FakeAI;
let painter: FakePictures;
let google: ReturnType<typeof startGoogle>;
let home: Household;
let owner: Person;
let ben: Browser;
let benId: string;

beforeEach(async () => {
  setClock(NOW);
  posthog = await startPosthog();
  ai = await startFakeAI();
  painter = await startFakePictures();

  withEnv({
    ...GOOGLE_ENV,
    OWNER_EMAIL,
    SIGN_UP: 'open',
    TERMS_URL: 'https://komoda.test/terms',
    PRIVACY_URL: 'https://komoda.test/privacy',
    ...PLANS,
  });

  google = startGoogle([{ sub: '2', email: BEN, name: 'Ben' }]);
  home = await startHousehold();
  owner = await home.enterOwner();

  withEnv({
    ...ai.env,
    ...painter.env,
    ANTHROPIC_API_KEY: 'shared',
    AI_PROVIDER: 'anthropic, openrouter',
  });

  ai.answers.shirt = { name: 'Shirt' };

  ben = new Browser(home.server, google);
  await ben.signIn(BEN);
  await ben.open('POST', '/api/agreement', { adult: true, terms: true });
  benId = (await ben.open('GET', '/api/session')).body.who;
});

afterEach(async () => {
  google.close();
  await home.close();
  await painter.close();
  await ai.close();
  await posthog.close();
});

const ask = (id: string) => runAsUser(id, () => askAI(home.server, A_QUESTION));
const take = (use: 'pictures' | 'tryons') =>
  runAsUser(benId, () => takeUse(home.server.store, use));
const getCan = (id: string) => runAsUser(id, () => getAbilities(home.server));
const getSystem = async () => (await ben.open('GET', '/api/system')).body.data;
const choose = (plan: string) => owner.request('PUT', `/api/people/${benId}/plan`, { plan });

const getUses = async () =>
  Object.fromEntries(
    (await getSystem()).limits.uses.map((one: { name: string; used: number; most: number }) => [
      one.name,
      [one.used, one.most],
    ]),
  );

describe('what is counted about plans', () => {
  it('counts how somebody joined, the limit they met and the plan they got', async () => {
    await expect(ask(benId)).rejects.toThrow();
    await choose('paid');
    await home.server.analytics.stop();

    const mine = (name: string) =>
      posthog.named(name).filter(({ distinct_id }) => distinct_id === benId);

    expect(mine('signed up')[0].properties).toMatchObject({ way: 'google', plan: 'free' });
    expect(mine('limit reached')[0].properties).toMatchObject({ use: 'readings', plan: 'free' });
    expect(mine('paid plan changed')[0].properties).toMatchObject({ plan: 'paid' });
  });
});

describe('somebody who signed up', () => {
  it('starts on the free plan', async () => {
    expect(getCan(benId)).toMatchObject({
      read: false,
      chat: false,
      search: false,
      hear: false,
      pictures: true,
      tryon: false,
    });

    await expect(ask(benId)).rejects.toThrow('This isn’t part of your account.');
    expect(await getUses()).toEqual({ pictures: [0, 3] });
    expect((await getSystem()).storageMb).toBe(500);
  });

  it('gets the start amount once, and the monthly one again', async () => {
    take('pictures');
    take('pictures');
    expect(await getUses()).toEqual({ pictures: [2, 3] });
    take('pictures');
    expect(() => take('pictures')).toThrow('You get more on the 1st.');

    setClock(NOW + 31 * 864e5);
    expect(await getUses()).toEqual({ pictures: [0, 1] });
    take('pictures');
    expect(() => take('pictures')).toThrow('You get more on the 1st.');
  });

  it('keeps what is left of the start amount for later months', async () => {
    take('pictures');
    take('pictures');
    setClock(NOW + 31 * 864e5);
    expect(await getUses()).toEqual({ pictures: [1, 3] });
  });

  it('gets back what was not made, also from the start amount', async () => {
    take('pictures');
    const giveBack = take('pictures');
    runAsUser(benId, giveBack);
    expect(await getUses()).toEqual({ pictures: [1, 3] });
  });

  it('gets the paid limits and their start amount when the owner changes the plan', async () => {
    take('pictures');
    take('pictures');
    expect((await choose('paid')).status).toBe(200);

    expect(getCan(benId)).toMatchObject({ read: true, chat: true, search: false, tryon: true });
    expect(await getUses()).toMatchObject({ readings: [0, 3], pictures: [1, 50], tryons: [0, 3] });
    expect((await getSystem()).storageMb).toBe(2000);
    await expect(ask(benId)).resolves.toEqual({ name: 'Shirt' });

    await choose('free');
    expect(await getUses()).toEqual({ pictures: [2, 3] });
  });

  it('has try-ons and product pictures counted apart', async () => {
    await choose('paid');
    take('tryons');
    expect(await getUses()).toMatchObject({ pictures: [0, 50], tryons: [1, 3] });
  });

  it('cannot change the plan alone', async () => {
    const path = `/api/people/${benId}/plan`;
    expect((await ben.open('PUT', path, { plan: 'paid' })).status).toBe(403);
    expect(await getUses()).toEqual({ pictures: [0, 3] });
  });
});

describe('everybody else', () => {
  it('has no plan: the owner and the people on the list keep what they had', async () => {
    withEnv({ PERSON_READINGS: '1' });
    const eve = await home.letIn('eve@example.com');
    expect(getCan(eve.id)).toMatchObject({ read: true, chat: true, pictures: true, tryon: true });
    await ask(eve.id);
    await expect(ask(eve.id)).rejects.toThrow('You get more on the 1st.');

    await ask(owner.id);
    await ask(owner.id);
    expect((await owner.get('/api/system')).body.data).not.toHaveProperty('limits');
    expect((await owner.get('/api/people/signed-up')).body.data).toMatchObject([{ plan: 'free' }]);
    const path = `/api/people/${eve.id}/plan`;
    expect((await owner.request('PUT', path, { plan: 'paid' })).status).toBe(404);
  });

  it('includes somebody who signed up and is then put on the list', async () => {
    withEnv({ ALLOWED_EMAILS: BEN });
    expect(getCan(benId)).toMatchObject({ read: true, tryon: true });
    expect(await getSystem()).not.toHaveProperty('limits');
  });
});

describe('a key of its own for a plan', () => {
  beforeEach(() => withEnv({ FREE_OPENROUTER_API_KEY: 'only-free' }));

  it('pays for the pictures of free people and for the check of them', async () => {
    const front = await shirt({ ground: '#b9b2a4' });

    await runAsUser(benId, async () => {
      const { store, media } = home.server;
      const { id } = await media.save(front, 'photo');
      store.change(() => store.save('item', anItem({ id: 'shirt', photos: { front: id } })));
    });

    home.server.jobs.start();
    expect((await ben.open('POST', '/api/items/shirt/flatlay', {})).status).toBe(200);
    await home.server.jobs.waitUntilIdle(60_000);

    expect(painter.orders).toHaveLength(1);
    expect(painter.orders[0].headers.authorization).toBe('Bearer only-free');
    expect(painter.seen).toContain('POST /openrouter/v1/chat/completions');
    expect(ai.calls).toEqual([]);

    withEnv({ OPENROUTER_BASE_URL: ai.env.OPENROUTER_BASE_URL });
    ai.answers.judge = { name: 'Same' };
    await runAsUser(benId, () => askAI(home.server, { ...A_QUESTION, what: 'judge' }));
    expect(ai.calls.map(({ headers }) => headers.authorization)).toEqual(['Bearer only-free']);
  });

  it('is not used for anybody else', async () => {
    await choose('paid');
    await ask(benId);
    await ask(owner.id);
    expect(ai.calls.map(({ headers }) => headers['x-api-key'])).toEqual(['shared', 'shared']);
  });
});

describe('a wrong setting', () => {
  it.each([
    [{ PAID_LIMITS: undefined }, 'belong together'],
    [{ FREE_LIMITS: 'photos:3' }, 'FREE_LIMITS does not know photos:3'],
    [{ FREE_LIMITS: 'pictures:-3' }, 'FREE_LIMITS does not know pictures:-3'],
    [{ PAID_LIMITS: 'storage:5+5' }, 'PAID_LIMITS does not know storage:5+5'],
  ])('stops the start: %o', (setting, reason) => {
    withEnv(setting);
    expect(checkServerSettings).toThrow(reason);
  });
});
