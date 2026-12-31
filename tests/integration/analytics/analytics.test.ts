import type { Draft } from '@komoda/domain/types.ts';
import { askAI } from '@komoda/server/ai/ask.ts';
import { createPicture, getProductModel, type Shot } from '@komoda/server/ai/picture-models.ts';
import { EVENTS } from '@komoda/server/analytics/request-events.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type FakeAI, startFakeAI } from '../../fakes/ai.ts';
import { startFakePictures } from '../../fakes/pictures.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { startHousehold } from '../../fixtures/household.ts';
import { aPhoto } from '../../fixtures/photo.ts';
import { startPosthog } from '../../fixtures/posthog.ts';

let posthog: Awaited<ReturnType<typeof startPosthog>>;
let dresser: TestDresser;
let ai: FakeAI | undefined;

beforeEach(async () => {
  posthog = await startPosthog();
});

afterEach(async () => {
  await dresser.close();
  await posthog.close();
  await ai?.close();
  ai = undefined;
});

const GARMENT = { name: 'Secret red dress', type: 'dress', colors: ['red'] };

describe('counting what people do', () => {
  it('counts only actions of real routes', async () => {
    dresser = await startDresser({ modules: 'all' });
    const { app } = dresser.server;

    const unknown = Object.keys(EVENTS).filter(key => {
      const [method, url] = key.split(' ');
      return !app.hasRoute({ method: method as 'GET', url });
    });

    expect(unknown).toEqual([]);
  });

  it('sends an action with the account id and nothing about the garment', async () => {
    dresser = await startDresser({ modules: 'all' });
    expect((await dresser.post('/api/items', GARMENT)).status).toBe(200);
    await dresser.server.analytics.stop();

    const [added] = posthog.named('garment typed in');
    expect(added).toMatchObject({ distinct_id: 'owner', properties: { $geoip_disable: true } });
    expect(JSON.stringify(posthog.requests)).not.toMatch(/Secret|ann@example/);
  });

  it('says how well a photo was read, without what was read', async () => {
    dresser = await startDresser({ modules: 'all' });
    const { store, analytics } = dresser.server;

    const photo: Draft = {
      id: 'd1',
      from: 'photos',
      state: 'ready',
      item: { ...GARMENT, type: 'dress', colour: 'red', brand: 'Hidden', src: { brand: 'label' } },
      unsure: [],
      created: Date.now() - 3 * 60_000,
    };

    store.change(() => store.save('draft', photo));

    const accepted = await dresser.post('/api/drafts/d1/accept', {
      item: { name: 'Secret dress', colour: 'red' },
    });

    expect(accepted.status).toBe(200);
    await analytics.stop();

    expect(posthog.named('garment added')[0].properties).toMatchObject({
      from: 'photos',
      corrected: ['name'],
      corrections: 1,
      minutes: 3,
      isMerged: false,
    });

    expect(JSON.stringify(posthog.requests)).not.toMatch(/Secret|Hidden|"red"/);
  });

  it('says which kinds of settings were changed, not to what', async () => {
    dresser = await startDresser({ modules: 'all' });

    await dresser.patch('/api/settings', {
      place: { name: 'Hiddentown', lat: 12.34, lon: 56.78 },
      onboarded: true,
    });

    await dresser.server.analytics.stop();

    expect(posthog.named('settings changed')[0].properties.fields).toEqual(['onboarded', 'place']);
    expect(JSON.stringify(posthog.requests)).not.toMatch(/Hiddentown|12\.34/);
  });

  it('names a refused action', async () => {
    dresser = await startDresser({ modules: 'all' });
    await dresser.post('/api/items', { type: 'nonsense' });
    await dresser.server.analytics.stop();

    expect(posthog.named('action failed')[0].properties).toMatchObject({
      action: 'garment typed in',
      code: 'invalid',
    });

    expect(posthog.named('$exception')).toEqual([]);
  });

  it('counts nobody who switched it off, but still reports errors without the person', async () => {
    dresser = await startDresser({ modules: 'all' });
    await dresser.patch('/api/settings', { shareUsage: false });
    await dresser.post('/api/items', GARMENT);

    const sent = await dresser.call('POST', '/api/analytics/e/', { event: 'x' });
    dresser.server.analytics.captureError(new Error('Broken for ann@example.com\nparams: dress'));
    await dresser.server.analytics.stop();

    expect(sent.body).toEqual({ status: 1 });
    expect(posthog.events.map(({ event }) => event)).toEqual(['$exception']);
    const [{ distinct_id, properties, options }] = posthog.events;
    expect(distinct_id).toBe('server');
    expect(options).toEqual({ process_person_profile: false });
    expect(properties.$exception_list[0].value).toBe('Broken for …@…\nparams: …');
  });

  it('sends nothing and tells the browser nothing without a key', async () => {
    withEnv({ POSTHOG_KEY: undefined });
    dresser = await startDresser({ modules: 'all' });
    await dresser.post('/api/items', GARMENT);
    dresser.server.analytics.captureError(new Error('Broken'));
    await dresser.server.analytics.stop();

    expect((await dresser.get('/api/session')).body.analytics).toBeUndefined();
    expect((await dresser.state()).me?.isCounted).toBeUndefined();
    expect((await dresser.post('/api/analytics/e/', {})).status).toBe(404);
    expect(posthog.requests).toEqual([]);
  });

  it('works when PostHog is away', async () => {
    await posthog.close();
    dresser = await startDresser({ modules: 'all' });
    expect((await dresser.post('/api/items', GARMENT)).status).toBe(200);
    expect((await dresser.post('/api/analytics/e/', {})).status).toBe(200);
  });
});

describe('events from the browser', () => {
  const send = (path: string, headers: Record<string, string> = {}) =>
    dresser.server.app.inject({
      method: 'POST',
      url: `/api/analytics${path}`,
      headers: { 'content-type': 'text/plain', ...headers },
      payload: '{"event":"$pageview"}',
    });

  it('passes them on without cookies or addresses', async () => {
    dresser = await startDresser();
    const reply = await send('/e/?ip=0', { cookie: dresser.cookie, 'x-forwarded-for': '1.2.3.4' });

    expect(reply.statusCode).toBe(200);
    const [{ path, headers }] = posthog.requests;
    expect(path).toBe('/e/?ip=0');
    expect(headers.cookie).toBeUndefined();
    expect(headers['x-forwarded-for']).toBeUndefined();
    expect(posthog.events[0].event).toBe('$pageview');
  });

  it('takes them only from somebody signed in, and only for events', async () => {
    dresser = await startDresser();
    expect((await send('/e/')).statusCode).toBe(401);
    expect((await send('/api/projects', { cookie: dresser.cookie })).statusCode).toBe(404);
    expect((await send('/e/../api', { cookie: dresser.cookie })).statusCode).toBe(404);
    expect(posthog.requests).toEqual([]);
  });
});

describe('what the AI costs', () => {
  const ask = () =>
    askAI(dresser.server, {
      what: 'advice',
      schema: z.object({ word: z.string() }),
      system: 'Say one word.',
      text: 'My secret question',
      job: 'words',
    });

  async function start(answer: unknown) {
    ai = await startFakeAI({ advice: answer });

    withEnv({
      ...ai.env,
      AI_PROVIDER: 'openrouter',
      AI_MODEL: undefined,
      OPENROUTER_API_KEY: 'fake',
    });

    dresser = await startDresser();
  }

  it('records feature, model, tokens and cost of a call, not its words', async () => {
    await start({ word: 'private answer' });
    await ask();
    await dresser.server.analytics.stop();

    const [{ properties }] = posthog.named('$ai_generation');

    expect(properties).toMatchObject({
      feature: 'advice',
      $ai_provider: 'openrouter',
      $ai_is_error: false,
      $ai_total_cost_usd: 0.0123,
      $ai_model: expect.any(String),
      $ai_trace_id: expect.any(String),
      $ai_input_tokens: expect.any(Number),
      $ai_output_tokens: expect.any(Number),
      $ai_latency: expect.any(Number),
    });

    expect(JSON.stringify(posthog.requests)).not.toMatch(/secret question|private answer|Say one/);
  });

  it('records a call that failed', async () => {
    await start({ word: 'fine' });
    ai!.odd.push({ status: 400, message: 'secret reason' });
    await expect(ask()).rejects.toThrow();
    await dresser.server.analytics.stop();

    const failed = posthog.named('$ai_generation');
    expect(failed[0].properties).toMatchObject({ feature: 'advice', $ai_is_error: true });
    expect(failed[0].properties.$ai_error).toMatch(/^400/);
    expect(JSON.stringify(posthog.requests)).not.toContain('secret reason');
  });

  it('records what a picture cost', async () => {
    const pictures = await startFakePictures();
    withEnv({ ...pictures.env });
    dresser = await startDresser({ modules: 'all' });

    const book = { calls: () => [], save: () => {}, alive: () => true };
    const shot: Shot = { what: 'flatlay', prompt: 'secret', images: [await aPhoto()], ratio: 1 };

    await createPicture(dresser.server, getProductModel(), shot, book, 'one').finally(
      pictures.close,
    );

    await dresser.server.analytics.stop();

    expect(posthog.named('$ai_generation')[0].properties).toMatchObject({
      feature: 'flatlay',
      pictures: 1,
      $ai_total_cost_usd: 0.0432,
      $ai_input_tokens: 1400,
    });
  });
});

describe('somebody who deletes their account', () => {
  it('is counted once more, without the account id', async () => {
    const household = await startHousehold();
    await household.enterOwner();
    const ben = await household.letIn('ben@example.com');
    await ben.delete('/api/account', { confirm: 'delete' });
    await household.server.analytics.stop();
    await household.close();
    dresser = await startDresser();

    expect(posthog.named('account deleted')[0].distinct_id).toBe('server');

    const after = posthog.events.slice(
      posthog.events.findIndex(e => e.event === 'account deleted'),
    );

    expect(JSON.stringify(after)).not.toContain(ben.id);
  });
});
