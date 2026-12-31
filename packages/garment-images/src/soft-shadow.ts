import { openImage } from '@komoda/images/open-image.ts';
import { readRgba } from './pixels.ts';

interface Layer {
  blur: number;
  down: number;
  strength: number;
}

const LAYERS: Layer[] = [
  { blur: 20, down: 14, strength: 0.16 },
  { blur: 4, down: 3, strength: 0.16 },
];

async function getShadow(cover: Uint8Array, width: number, height: number, layer: Layer) {
  const scale = height / 1200;
  const lowered = Buffer.alloc(width * height);

  lowered.set(
    cover.subarray(0, width * (height - Math.round(layer.down * scale))),
    width * Math.round(layer.down * scale),
  );

  return openImage(lowered, { raw: { width, height, channels: 1 } })
    .blur(Math.max(0.3, layer.blur * scale))
    .toColourspace('b-w')
    .raw()
    .toBuffer();
}

export async function addSoftShadow(garment: Buffer): Promise<Buffer> {
  const { data, width, height } = await readRgba(openImage(garment));
  const cover = Uint8Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]);
  const shadows = await Promise.all(LAYERS.map(layer => getShadow(cover, width, height, layer)));
  const ground = Buffer.alloc(width * height * 4);

  for (let i = 0; i < width * height; i++) {
    const light = LAYERS.reduce(
      (left, { strength }, layer) => left * (1 - (strength * shadows[layer][i]) / 255),
      1,
    );

    ground[i * 4 + 3] = Math.round(255 * (1 - light));
  }

  return openImage(ground, { raw: { width, height, channels: 4 } })
    .composite([{ input: garment }])
    .png()
    .toBuffer();
}
