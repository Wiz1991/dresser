import { getBounds } from '@komoda/domain/photos/pose.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { readRgba } from './pixels.ts';
import { createMask } from './plain-ground.ts';

const SHAPE = 5 / 6;
const GARMENT_SHARE = 0.74;
const LOOK_AT = 400;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export async function makeTile(picture: Buffer, width: number): Promise<Buffer> {
  const frame = await findFrame(picture);
  const framed = frame ? await cutOut(picture, frame) : openImage(picture);
  return framed.resize({ width }).webp({ quality: 84 }).toBuffer();
}

async function findFrame(picture: Buffer): Promise<Box | null> {
  const { width: fullWidth, hasAlpha } = await openImage(picture).metadata();
  if (hasAlpha) {
    return null;
  }

  const { data, width, height } = await readRgba(
    openImage(picture).resize({
      width: LOOK_AT,
      height: LOOK_AT,
      fit: 'inside',
      withoutEnlargement: true,
    }),
  );

  const garment = getBounds(createMask(data, width, height), width, height);
  if (!garment) {
    return null;
  }

  const { x, y, w, h } = garment;
  const isCutOff = x <= 1 || y <= 1 || x + w >= width - 1 || y + h >= height - 1;
  if (isCutOff) {
    return null;
  }

  const scale = fullWidth / width;
  const frameWidth = Math.max(w, h * SHAPE) / GARMENT_SHARE;
  const frameHeight = frameWidth / SHAPE;
  const left = Math.round((x + w / 2 - frameWidth / 2) * scale);
  const top = Math.round((y + h / 2 - frameHeight / 2) * scale);

  return {
    left,
    top,
    width: Math.round(frameWidth * scale),
    height: Math.round(frameHeight * scale),
  };
}

async function cutOut(picture: Buffer, frame: Box) {
  const { width, height } = await openImage(picture).metadata();
  const left = Math.max(0, frame.left);
  const top = Math.max(0, frame.top);
  const right = Math.min(width, frame.left + frame.width);
  const bottom = Math.min(height, frame.top + frame.height);

  const part = await openImage(picture)
    .extract({ left, top, width: right - left, height: bottom - top })
    .extend({
      left: left - frame.left,
      top: top - frame.top,
      right: frame.left + frame.width - right,
      bottom: frame.top + frame.height - bottom,
      extendWith: 'copy',
    })
    .png({ compressionLevel: 1 })
    .toBuffer();

  return openImage(part);
}
