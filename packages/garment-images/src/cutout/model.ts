import { askImages } from '@komoda/images/cloudflare-images.ts';
import { encode } from '@komoda/images/codecs.ts';

export const MODEL_SIDE = 1024;

export type Infer = (rgb: Uint8Array) => Promise<{ likelihood: Float32Array; ms: number }>;

export const findForeground: Infer = async data => {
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
