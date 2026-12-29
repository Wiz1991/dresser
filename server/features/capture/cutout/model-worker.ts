import { availableParallelism } from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import * as ort from 'onnxruntime-node';
import { MODEL_SIDE } from './model.ts';

const PIXELS = MODEL_SIDE * MODEL_SIDE;
const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];

export interface Answer {
  likelihood?: Float32Array<ArrayBuffer>;
  ms?: number;
  error?: string;
}

const tables = MEAN.map((mean, channel) =>
  Float32Array.from({ length: 256 }, (_, byte) => (byte / 255 - mean) / DEVIATION[channel]),
);

const session = await ort.InferenceSession.create(workerData, {
  intraOpNumThreads: Math.max(1, Math.min(6, availableParallelism() - 1)),
  interOpNumThreads: 1,
  enableCpuMemArena: true,
  enableMemPattern: false,
  logSeverityLevel: 3,
  extra: { session: { intra_op: { allow_spinning: '0' } } },
});

async function look(rgb: Uint8Array) {
  const input = new ort.Tensor('float32', toInput(rgb), [1, 3, MODEL_SIDE, MODEL_SIDE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  return toLikelihood(result[session.outputNames[0]].data as Float32Array);
}

function toInput(rgb: Uint8Array) {
  const input = new Float32Array(3 * PIXELS);

  for (let channel = 0; channel < 3; channel++) {
    const plane = channel * PIXELS;
    const table = tables[channel];

    for (let i = 0; i < PIXELS; i++) {
      input[plane + i] = table[rgb[i * 3 + channel]];
    }
  }

  return input;
}

function toLikelihood(output: Float32Array) {
  const likelihood = new Float32Array(PIXELS);

  for (let i = 0; i < PIXELS; i++) {
    likelihood[i] = 1 / (1 + Math.exp(-output[i]));
  }

  return likelihood;
}

parentPort!.on('message', async (rgb: Uint8Array) => {
  const started = performance.now();

  try {
    const likelihood = await look(rgb);
    const ms = performance.now() - started;
    parentPort!.postMessage({ likelihood, ms } satisfies Answer, [likelihood.buffer]);
  } catch (error) {
    parentPort!.postMessage({ error: String(error) } satisfies Answer);
  }
});

parentPort!.postMessage('ready');
