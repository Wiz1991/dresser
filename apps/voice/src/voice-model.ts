import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import type { InferenceSession, Tensor } from 'onnxruntime-node';
import { SAMPLE_RATE, toWav } from './wav.ts';

const getFile = (name: string) => join(import.meta.dirname, 'model', name);

const LANGUAGES =
  'en ko ja ar bg cs da de el es et fi fr hi hr hu id it lt lv nl pl pt ro ru sk sl sv tr uk vi'.split(
    ' ',
  );

const ANY_LANGUAGE = 'na';

const STEPS = 8;
const SPEED = 1.05;

const SAMPLES_PER_FRAME = 512 * 6;
const VALUES_PER_FRAME = 24 * 6;

interface Style {
  style_ttl: { dims: number[]; data: number[][][] };
  style_dp: { dims: number[]; data: number[][][] };
}

const SIGNS: [RegExp, string][] = [
  [/\p{Extended_Pictographic}/gu, ''],
  [/[–‑—]/g, '-'],
  [/[“”]/g, '"'],
  [/[‘’´`]/g, "'"],
  [/[_[\]|/#→←<>\\]/g, ' '],
  [/@/g, ' at '],
  [/\s+/g, ' '],
  [/ (?=[,.!?;:'])/g, ''],
];

export function prepareText(text: string, language: string) {
  const plain = SIGNS.reduce((words, [sign, instead]) => words.replace(sign, instead), text)
    .trim()
    .normalize('NFKD');
  const whole = /[.!?;:,'")\]}…。]$/.test(plain) ? plain : `${plain}.`;
  const short = language.split('-')[0].toLowerCase();
  const tag = LANGUAGES.includes(short) ? short : ANY_LANGUAGE;
  return `<${tag}>${whole}</${tag}>`;
}

function makeNoise(count: number) {
  const pick = () =>
    Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

  return Float32Array.from({ length: count }, pick);
}

export type Say = (text: string, language: string) => Promise<Buffer>;

export async function loadVoice(): Promise<Say> {
  const { InferenceSession, Tensor } = await import('onnxruntime-node');

  const open = (name: string): Promise<InferenceSession> =>
    InferenceSession.create(getFile(name), {
      intraOpNumThreads: Math.min(2, availableParallelism()),
      interOpNumThreads: 1,
      logSeverityLevel: 3,
    });

  const [duration, encoder, estimator, vocoder, places, style] = await Promise.all([
    open('duration_predictor.onnx'),
    open('text_encoder.onnx'),
    open('vector_estimator.onnx'),
    open('vocoder.onnx'),
    readFile(getFile('unicode_indexer.json'), 'utf8').then(text => JSON.parse(text) as number[]),
    readFile(getFile('F1.json'), 'utf8').then(text => JSON.parse(text) as Style),
  ]);

  const numbers = (values: Float32Array, dims: number[]) => new Tensor('float32', values, dims);
  const ones = (count: number) => numbers(new Float32Array(count).fill(1), [1, 1, count]);
  const one = (value: number) => numbers(Float32Array.of(value), [1]);
  const styleTensor = ({ dims, data }: Style['style_dp']) =>
    numbers(Float32Array.from(data.flat(2)), dims);
  const style_ttl = styleTensor(style.style_ttl);
  const style_dp = styleTensor(style.style_dp);

  return async (text, language) => {
    const ids = [...prepareText(text, language)]
      .map(sign => places[sign.charCodeAt(0)] ?? -1)
      .filter(place => place >= 0);
    const text_ids = new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const text_mask = ones(ids.length);

    const length = await duration.run({ text_ids, style_dp, text_mask });
    const seconds = (length.duration.data as Float32Array)[0] / SPEED;
    const { text_emb } = await encoder.run({ text_ids, style_ttl, text_mask });

    const samples = Math.floor(seconds * SAMPLE_RATE);
    const frames = Math.ceil(samples / SAMPLES_PER_FRAME);
    const latent_mask = ones(frames);

    let latent: Tensor = numbers(makeNoise(VALUES_PER_FRAME * frames), [
      1,
      VALUES_PER_FRAME,
      frames,
    ]);

    for (let step = 0; step < STEPS; step++) {
      const better = await estimator.run({
        noisy_latent: latent,
        text_emb,
        style_ttl,
        text_mask,
        latent_mask,
        total_step: one(STEPS),
        current_step: one(step),
      });

      latent = better.denoised_latent;
    }

    const { wav_tts } = await vocoder.run({ latent });
    return toWav((wav_tts.data as Float32Array).subarray(0, samples));
  };
}
