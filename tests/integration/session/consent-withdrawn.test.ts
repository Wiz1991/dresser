import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { type FakeAI, startFakeAI } from '../../fakes/ai.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { aHead } from '../../fixtures/head.ts';

const ADVICE = { sum: 'Olive suits your skin.', suits: null, avoid: null, pieces: null, ideas: [] };

let ai: FakeAI;
let dresser: TestDresser;

beforeAll(async () => {
  ai = await startFakeAI();
});

afterAll(() => ai.close());

beforeEach(async () => {
  withEnv({ ANTHROPIC_BASE_URL: ai.url, ANTHROPIC_API_KEY: 'fake' });
  dresser = await startDresser({ modules: 'all', sample: true, jobs: true });
  dresser.server.store.setValue('sign-up', { at: 1, agreed: 1 });
  await dresser.patch('/api/settings', { adultConfirmed: true });
  await dresser.post('/api/consent/body');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await dresser.close();
});

const withdraw = async () => {
  const answer = await dresser.delete('/api/consent/body');
  expect(answer.status).toBe(200);
};

const sendPhoto = async () =>
  dresser.upload(
    '/api/body/photos',
    [{ name: 'me.jpg', type: 'image/jpeg', data: await aHead() }],
    { kind: 'face', anyway: '1' },
  );

it('keeps no photo that was still on its way', async () => {
  const { media } = dresser.server;
  const save = media.save.bind(media);

  vi.spyOn(media, 'save').mockImplementation(async (...given) => {
    await withdraw();
    return save(...given);
  });

  const answer = await sendPhoto();

  expect(answer.body.code).toBe('needs_consent');
  expect((await dresser.state()).bodyPhotos).toEqual([]);
});

it('keeps no photo of a backup that was still being restored', async () => {
  expect((await sendPhoto()).status).toBe(200);
  const { app, media } = dresser.server;
  const headers = { 'x-dresser': '1', cookie: dresser.cookie };
  const { rawPayload: data } = await app.inject({ url: '/api/export', headers });
  await dresser.patch('/api/settings', { name: 'Sam' });
  const put = media.files.put.bind(media.files);

  vi.spyOn(media.files, 'put').mockImplementationOnce(async (...given) => {
    await withdraw();
    return put(...given);
  });

  const answer = await dresser.upload('/api/restore', [
    { name: 'a.zip', type: 'application/zip', data },
  ]);

  const { bodyPhotos, settings } = await dresser.state();
  expect(answer.body.code).toBe('needs_consent');
  expect(bodyPhotos).toEqual([]);
  expect(settings.name).toBe('Sam');
});

it('keeps no advice that was still being written with them', async () => {
  await dresser.patch('/api/settings', { look: { skin: '#c99a7b' } });

  ai.answers.style = async () => {
    await withdraw();
    return ADVICE;
  };

  expect((await dresser.post('/api/style/advice', { photos: true })).status).toBe(200);
  await dresser.jobsDone();

  const { advice, notices } = await dresser.state();
  expect(advice).toBeUndefined();
  expect(JSON.stringify(notices)).not.toContain('Working on your style advice');
});
