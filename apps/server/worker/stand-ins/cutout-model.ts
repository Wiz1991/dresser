import { askImages } from '@komoda/pictures/cloudflare-images.ts';
import { encode } from '@komoda/pictures/codecs.ts';
import type { Infer } from '../../features/capture/cutout/model.ts';

export const MODEL_SIDE = 1024;
const isPlain = () => process.env.DRESSER_CUTOUT === 'plain';
export const hasModel = () => !isPlain();

const infer: Infer = async data => {
  const start = Date.now();
  const square = { data, width: MODEL_SIDE, height: MODEL_SIDE, channels: 3 };

  const garment = await askImages(
    await encode(square, 'jpeg', { quality: 95 }),
    [{ segment: 'foreground' }],
    { format: 'rgba' },
  );

  if (garment.length !== MODEL_SIDE * MODEL_SIDE * 4) {
    throw new Error('The cut-out came back in another size');
  }

  const likelihood = new Float32Array(MODEL_SIDE * MODEL_SIDE);

  for (let i = 0; i < likelihood.length; i++) {
    likelihood[i] = garment[i * 4 + 3] / 255;
  }

  return { likelihood, ms: Math.min(Date.now() - start, 1000) };
};

export const loadModel = async (): Promise<Infer | null> => (isPlain() ? null : infer);
