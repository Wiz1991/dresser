import { type Lab, LIGHT } from '@komoda/domain/clothes/lab.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { convertLab65ToRgb, convertRgbToLrgb } from 'culori/fn';
import { getPalette, toByte, toLab, toNamedColour } from '../colour-space.ts';
import { evenOutLight, findLight, type Light } from '../lighting.ts';
import { sharpenOutline } from './edges.ts';
import type { Finding, FoundGarment, Photo } from './find-garment.ts';
import { createEmptyError } from './find-garment.ts';
import { fillFaintPatches } from './garment-pieces.ts';
import { paintCutout } from './paint.ts';
import { growShape, resample, shrinkShape, toMask } from './shapes.ts';
import { getTilt } from './tilt.ts';

const GARMENT_WIDTH = 860;
const GARMENT_HEIGHT = 1040;

interface Crop {
  left: number;
  top: number;
  width: number;
  height: number;
  mask: { x0: number; y0: number; x1: number; y1: number };
  outWidth: number;
  outHeight: number;
  perMaskPixel: number;
}

function planCrop(
  photo: Photo,
  found: FoundGarment,
  on: Uint8Array,
  degrees: number,
  size: number,
): Crop {
  const box = getGarmentBox(on, found.width, found.height, degrees);
  if (box.x1 <= box.x0) {
    throw createEmptyError();
  }

  const length = Math.max(box.x1 - box.x0, box.y1 - box.y0);
  const margin = Math.max(4, Math.round(length * 0.03));
  const x0 = Math.max(0, box.x0 - margin);
  const y0 = Math.max(0, box.y0 - margin);
  const x1 = Math.min(found.width, box.x1 + margin + 1);
  const y1 = Math.min(found.height, box.y1 + margin + 1);

  const perMask = photo.width / found.width;
  const left = Math.round(x0 * perMask);
  const top = Math.round(y0 * perMask);
  const width = Math.min(photo.width - left, Math.round((x1 - x0) * perMask));
  const height = Math.min(photo.height - top, Math.round((y1 - y0) * perMask));

  const scale = Math.min(
    (GARMENT_WIDTH * size) / (box.turnedWidth * perMask),
    (GARMENT_HEIGHT * size) / (box.turnedHeight * perMask),
  );

  return {
    left,
    top,
    width,
    height,
    mask: { x0, y0, x1, y1 },
    outWidth: Math.max(8, Math.round(width * scale)),
    outHeight: Math.max(8, Math.round(height * scale)),
    perMaskPixel: scale * perMask,
  };
}

function getGarmentBox(on: Uint8Array, width: number, height: number, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let x0 = width;
  let y0 = height;
  let x1 = 0;
  let y1 = 0;
  let turnedLeft = 1e9;
  let turnedRight = -1e9;
  let turnedTop = 1e9;
  let turnedBottom = -1e9;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!on[y * width + x]) {
        continue;
      }

      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      const turnedX = x * cos - y * sin;
      const turnedY = x * sin + y * cos;
      turnedLeft = Math.min(turnedLeft, turnedX);
      turnedRight = Math.max(turnedRight, turnedX);
      turnedTop = Math.min(turnedTop, turnedY);
      turnedBottom = Math.max(turnedBottom, turnedY);
    }
  }

  return {
    x0,
    y0,
    x1,
    y1,
    turnedWidth: turnedRight - turnedLeft + 1,
    turnedHeight: turnedBottom - turnedTop + 1,
  };
}

const MOST_TINT = { paper: 34, ground: 11 };
const LEAST_TINT = 2;
const PALE = 78;

function balance(paper: Lab | undefined, ground: Lab | undefined): number[] | null {
  const reference = paper ?? ground;
  if (!reference) {
    return null;
  }

  const [lightness, a, b] = reference;
  const tint = Math.hypot(a, b);
  if (tint < LEAST_TINT || tint > (paper ? MOST_TINT.paper : MOST_TINT.ground)) {
    return null;
  }
  if (!paper && lightness < PALE) {
    return null;
  }

  const { rgb, Y } = getLinearLight(reference);
  const strength = paper ? 1 : 0.7;
  const gains = rgb
    .map(value => (Y / value) ** strength)
    .map(gain => Math.max(0.62, Math.min(1.7, gain)));
  const brightness =
    gains[0] * 0.2126 * rgb[0] + gains[1] * 0.7152 * rgb[1] + gains[2] * 0.0722 * rgb[2];

  return gains.map(gain => (gain * Y) / brightness);
}

function getLinearLight(colour: Lab) {
  const { r, g, b } = convertRgbToLrgb(convertLab65ToRgb(toNamedColour(colour)));
  const rgb = [r, g, b].map(value => Math.max(0.02, value));
  return { rgb, Y: ((colour[0] + 16) / 116) ** 3 };
}

const getGainTable = (gain: number) =>
  Uint8Array.from({ length: 256 }, (_, byte) => toByte(LIGHT[byte] * gain));

export interface Cutout extends Omit<Finding, 'paper'> {
  image: Buffer;
  turned?: number;
  gain?: number[];
  evened?: boolean;
}

type Picture = Pick<Cutout, 'image' | 'turned' | 'gain' | 'evened'>;

const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 1200;
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

export async function renderCutout(
  photo: Photo,
  found: FoundGarment,
  { size = 1 }: { size?: number } = {},
): Promise<Picture> {
  const on = toMask(found.garment);
  const turned = getTilt(on, found.width, found.height);
  const crop = planCrop(photo, found, on, turned, size);
  const { outWidth, outHeight, perMaskPixel } = crop;

  const rgb = await cropPhoto(photo, crop);
  const { light, gain } = await studyLight(photo, found, on);

  if (light) {
    evenOutLight(rgb, outWidth, outHeight, light, (x, y) => [
      (crop.left + (x / outWidth) * crop.width) / photo.width,
      (crop.top + (y / outHeight) * crop.height) / photo.height,
    ]);
  }

  const alpha = sharpenOutline(cropMask(found, crop), rgb, outWidth, outHeight, perMaskPixel);
  fillFaintPatches(alpha, outWidth, outHeight);
  const gains = (gain ?? [1, 1, 1]).map(getGainTable);
  const pixels = paintCutout(rgb, alpha, outWidth, outHeight, perMaskPixel, gains);

  return {
    image: await placeOnCanvas(pixels, outWidth, outHeight, turned, size),
    ...(turned && { turned }),
    ...(gain && { gain: gain.map(value => +value.toFixed(3)) }),
    ...(light && { evened: true }),
  };
}

const getRawPhoto = ({ rgb, width, height }: Photo) =>
  openImage(rgb, { raw: { width, height, channels: 3 } });

const cropPhoto = (photo: Photo, { left, top, width, height, outWidth, outHeight }: Crop) =>
  getRawPhoto(photo)
    .extract({ left, top, width, height })
    .resize(outWidth, outHeight, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer();

function cropMask({ garment, width }: FoundGarment, { mask, outWidth, outHeight }: Crop) {
  const partWidth = mask.x1 - mask.x0;
  const partHeight = mask.y1 - mask.y0;
  const part = new Float32Array(partWidth * partHeight);

  for (let y = 0; y < partHeight; y++) {
    const start = (mask.y0 + y) * width + mask.x0;
    part.set(garment.subarray(start, start + partWidth), y * partWidth);
  }

  return resample(part, partWidth, partHeight, outWidth, outHeight);
}

async function studyLight(
  photo: Photo,
  found: FoundGarment,
  on: Uint8Array,
): Promise<{ light: Light | null; gain: number[] | null }> {
  const { width, height } = found;

  if (!found.confident) {
    return { light: null, gain: balance(found.paper, undefined) };
  }

  const small = await getRawPhoto(photo).resize(width, height, { fit: 'fill' }).raw().toBuffer();
  const margin = Math.round(Math.min(width, height) * 0.02);
  const around = growShape(on, width, height, margin).map(isNear => 1 - isNear);
  const light = findLight(small, width, height, shrinkShape(on, width, height, margin), around);
  const ground = getPalette(toLab(small, width * height), i => !!around[i], 9, 3)[0];
  const isOneColour = ground?.share > 0.6;
  return { light, gain: balance(found.paper, isOneColour ? ground.lab : undefined) };
}

async function placeOnCanvas(
  pixels: Buffer,
  width: number,
  height: number,
  degrees: number,
  size: number,
) {
  const canvasWidth = CANVAS_WIDTH * size;
  const canvasHeight = CANVAS_HEIGHT * size;
  const garment = openImage(pixels, { raw: { width, height, channels: 4 } });

  const straight = degrees
    ? openImage(
        await garment
          .rotate(degrees, { background: CLEAR })
          .png({ compressionLevel: 1 })
          .toBuffer(),
      )
    : garment;

  const { data, info } = await straight
    .trim({ background: CLEAR, threshold: 1 })
    .resize({
      width: GARMENT_WIDTH * size,
      height: GARMENT_HEIGHT * size,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png({ compressionLevel: 2 })
    .toBuffer({ resolveWithObject: true });

  const canvas = { width: canvasWidth, height: canvasHeight, channels: 4, background: CLEAR };

  return openImage({ create: canvas })
    .composite([
      {
        input: data,
        left: Math.round((canvasWidth - info.width) / 2),
        top: Math.round((canvasHeight - info.height) / 2),
      },
    ])
    .png({ compressionLevel: 6 })
    .toBuffer();
}
