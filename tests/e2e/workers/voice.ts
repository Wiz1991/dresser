import { DurableObject } from 'cloudflare:workers';
import { toWav } from '@komoda/voice/voice-model.ts';

const SAMPLE_RATE = 44_100;
const TONE = 220;

const hum = () =>
  toWav(
    Float32Array.from({ length: SAMPLE_RATE }, (_, i) =>
      Math.sin((i / SAMPLE_RATE) * TONE * 2 * Math.PI),
    ),
  );

export class Voice extends DurableObject {
  fetch({ method }: Request) {
    return new Response(method === 'POST' ? (hum() as BodyInit) : null);
  }
}
