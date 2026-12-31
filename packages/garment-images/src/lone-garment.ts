import { getBounds } from '@komoda/domain/photos/pose.ts';
import { type OpenImage, openImage } from '@komoda/images/open-image.ts';
import { readRgba } from './pixels.ts';
import { createMask, cutFromPlainBackground } from './plain-ground.ts';

const LOOK_AT = 400;
const LEAST_SOLID = 0.6;
const CORNER = 0.03;
const CLEAR = '#0000';

export async function makeLoneGarment(picture: Buffer, width: number): Promise<Buffer> {
  const garment = await freeGarment(picture);
  const smaller = garment.resize({ width, withoutEnlargement: true });
  return smaller.webp({ quality: 86, alphaQuality: 90 }).toBuffer();
}

async function freeGarment(picture: Buffer): Promise<OpenImage> {
  const { hasAlpha } = await openImage(picture).metadata();
  if (hasAlpha) {
    return trimClearEdges(picture);
  }

  return (await standsAlone(picture))
    ? trimClearEdges(await cutFromPlainBackground(picture))
    : roundCorners(picture);
}

async function trimClearEdges(picture: Buffer) {
  try {
    const trimmed = await openImage(picture).trim({ background: CLEAR, threshold: 40 }).toBuffer();
    return openImage(trimmed);
  } catch {
    return openImage(picture);
  }
}

async function standsAlone(picture: Buffer) {
  const { data, width, height } = await readRgba(
    openImage(picture).rotate().resize({ width: LOOK_AT, height: LOOK_AT, fit: 'inside' }),
  );

  const mask = createMask(data, width, height);
  const box = getBounds(mask, width, height);
  if (!box) {
    return false;
  }

  const touchesEdge =
    box.x <= 1 || box.y <= 1 || box.x + box.w >= width - 1 || box.y + box.h >= height - 1;

  return !touchesEdge && measureSolidity(mask, width, height) >= LEAST_SOLID;
}

function measureSolidity(mask: Uint8Array, width: number, height: number) {
  let garment = 0;
  let outline = 0;

  for (let y = 0; y < height; y++) {
    const row = mask.subarray(y * width, (y + 1) * width);
    const first = row.indexOf(1);

    if (first >= 0) {
      outline += row.lastIndexOf(1) - first + 1;
      garment += row.reduce((count, pixel) => count + pixel, 0);
    }
  }

  return garment / Math.max(1, outline);
}

async function roundCorners(picture: Buffer) {
  const upright = await openImage(picture).rotate().toBuffer();
  const { width, height } = await openImage(upright).metadata();
  const radius = Math.round(Math.min(width, height) * CORNER);

  const shape = Buffer.from(
    `<svg width="${width}" height="${height}"><rect width="100%" height="100%" rx="${radius}"/></svg>`,
  );

  const rounded = await openImage(upright)
    .ensureAlpha()
    .composite([{ input: shape, blend: 'dest-in' }])
    .png({ compressionLevel: 1 })
    .toBuffer();

  return openImage(rounded);
}
