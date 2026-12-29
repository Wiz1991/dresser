import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { getModelsDir } from '../../../paths.ts';
import type { Answer } from './model-worker.ts';

export const MODEL_SIDE = 1024;

const getModelFile = () => join(getModelsDir(), 'birefnet-lite.onnx');
export const hasModel = () => existsSync(getModelFile());

export type Infer = (rgb: Uint8Array) => Promise<{ likelihood: Float32Array; ms: number }>;

let loading: Promise<Infer | null> | undefined;
export const loadModel = (): Promise<Infer | null> => (loading ??= load());

async function load(): Promise<Infer | null> {
  if (process.env.DRESSER_CUTOUT === 'plain' || !hasModel()) {
    return null;
  }

  try {
    const worker = new Worker(new URL('./model-worker.ts', import.meta.url), {
      workerData: getModelFile(),
    });

    await once(worker, 'message');
    worker.on('error', stopHelper);

    return async rgb => {
      worker.postMessage(rgb);
      const [{ likelihood, ms = 0, error }] = (await once(worker, 'message')) as [Answer];
      if (!likelihood) {
        throw new Error(error);
      }

      return { likelihood, ms };
    };
  } catch (error) {
    console.error('cut-out model could not be loaded:', String(error).slice(0, 200));
    return null;
  }
}

function stopHelper(error: unknown) {
  console.error('cut-out model stopped:', String(error).slice(0, 200));
  process.exit(1);
}
