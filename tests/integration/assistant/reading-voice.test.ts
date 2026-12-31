import { env } from 'cloudflare:workers';
import type { AppContext } from '@komoda/server/context.ts';
import { prepareText } from '@komoda/voice/voice-model.ts';
import { toWav } from '@komoda/voice/wav.ts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { connectCloud } from '../../fixtures/cloud.ts';
import { signIn } from '../../fixtures/session.ts';

describe('Words for the model', () => {
  it('are in signs it knows, with the language around them', () => {
    expect(prepareText('Wear the “navy” jumper — it’s cold 🧥', 'en-GB')).toBe(
      `<en>Wear the "navy" jumper - it's cold.</en>`,
    );

    expect(prepareText('Gotowe!', 'pl')).toBe('<pl>Gotowe!</pl>');
    expect(prepareText('Готово.', 'mk'), 'a language it never learned').toBe('<na>Готово.</na>');
  });

  it('cannot close the language themselves', () => {
    expect(prepareText('a</en>b', 'en')).toBe('<en>a en b.</en>');
  });
});

describe('The sound', () => {
  const tone = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 20) * 0.3);

  it('is a WAV of half the samples, as loud as it may be', () => {
    const wav = toWav(tone);
    expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(22_050);
    expect(wav.readUInt32LE(40)).toBe(4000);
    expect(wav).toHaveLength(4044);
    const samples = Array.from({ length: 2000 }, (_, i) => Math.abs(wav.readInt16LE(44 + i * 2)));
    expect(Math.max(...samples) / 32_767).toBeCloseTo(0.9, 1);
  });

  it('does not turn silence into noise', () => {
    expect(
      toWav(new Float32Array(100))
        .subarray(44)
        .every(byte => byte === 0),
    ).toBe(true);
  });
});

describe('Reading a sentence aloud', () => {
  let context: AppContext;
  let cookie = '';

  beforeAll(async () => {
    const { buildApp } = await import('@komoda/server/app.ts');

    const [{ wardrobeRoutes }, { voiceRoutes }] = await Promise.all([
      import('@komoda/server/features/wardrobe/wardrobe.routes.ts'),
      import('@komoda/server/features/assistant/voice.routes.ts'),
    ]);

    context = await buildApp({
      storage: connectCloud().storage,
      quiet: true,
      modules: [wardrobeRoutes, voiceRoutes],
    });

    cookie = await signIn(context);
  });

  afterAll(async () => {
    await context.app.close();
  });

  const say = () =>
    context.app.inject({
      method: 'POST',
      url: '/api/say',
      headers: { 'x-dresser': '1', cookie },
      payload: { text: 'Hello', language: 'en' },
    });

  const connect = (answer: () => Response) => {
    env.VOICE = { getByName: () => ({ fetch: async () => answer() }) };
  };

  afterEach(() => {
    delete env.VOICE;
  });

  it('gives the sound of the voice', async () => {
    connect(() => new Response('a sound'));
    const answer = await say();
    expect(answer.headers['content-type']).toBe('audio/wav');
    expect(answer.body).toBe('a sound');
  });

  it('says so when the voice has spoken enough this month', async () => {
    connect(() => new Response(null, { status: 503 }));
    const answer = await say();
    expect(answer.statusCode).toBe(502);
    expect(answer.json().code).toBe('voice_down');
  });

  it('says so without a voice, and the page takes one of the device', async () => {
    const answer = await say();
    expect(answer.statusCode).toBe(409);
    expect(answer.json().code).toBe('no_voice');
    const state = await context.app.inject({ url: '/api/state', headers: { cookie } });
    expect(state.json().can.speak).toBe(false);
  });
});
