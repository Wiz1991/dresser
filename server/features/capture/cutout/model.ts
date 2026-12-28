import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { getModelsDir } from '../../../paths.ts';

export const MODEL_SIDE = 1024;
const PIXELS = MODEL_SIDE * MODEL_SIDE;

const getModelFile = () => join(getModelsDir(), 'birefnet-lite.onnx');
export const hasModel = () => existsSync(getModelFile());

export type Infer = (rgb: Uint8Array) => Promise<Float32Array>;

let loading: Promise<Infer | null> | undefined;
export const loadModel = (): Promise<Infer | null> => (loading ??= load());

const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];

const getInputTables = () =>
  MEAN.map((mean, channel) =>
    Float32Array.from({ length: 256 }, (_, byte) => (byte / 255 - mean) / DEVIATION[channel]),
  );

async function load(): Promise<Infer | null> {
  if (process.env.DRESSER_CUTOUT === 'plain' || !hasModel()) {
    return null;
  }

  try {
    const ort = await import('onnxruntime-node');

    const session = await ort.InferenceSession.create(getModelFile(), {
      intraOpNumThreads: Math.max(1, Math.min(6, availableParallelism() - 1)),
      interOpNumThreads: 1,
      enableCpuMemArena: false,
      enableMemPattern: false,
      logSeverityLevel: 3,
    });

    const tables = getInputTables();

    return async rgb => {
      const input = new ort.Tensor('float32', toInput(rgb, tables), [1, 3, MODEL_SIDE, MODEL_SIDE]);
      const result = await session.run({ [session.inputNames[0]]: input });
      return toLikelihood(result[session.outputNames[0]].data as Float32Array);
    };
  } catch (error) {
    console.error('cut-out model could not be loaded:', String(error).slice(0, 200));
    return null;
  }
}

function toInput(rgb: Uint8Array, tables: Float32Array[]) {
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
