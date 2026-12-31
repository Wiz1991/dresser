import { openImage } from '@komoda/images/open-image.ts';
import { createEmptyError, type FoundGarment, findGarment, type Photo } from './find-garment.ts';
import { findForeground } from './model.ts';
import { type Cutout, renderCutout } from './render.ts';

interface Remembered {
  key: Uint8Array;
  isQuick: boolean;
  found: FoundGarment;
}

const recent: Remembered[] = [];
const MOST_REMEMBERED = 3;
const LONGEST_SIDE = 2200;
const LONGEST_SIDE_QUICK = 1024;
const SIZE_QUICK = 0.4;

export async function cutOut(
  file: Uint8Array,
  { isQuick = false }: { isQuick?: boolean } = {},
): Promise<Cutout> {
  const photo = await readPhoto(file, isQuick ? LONGEST_SIDE_QUICK : LONGEST_SIDE);
  const found = await findOrRecall(photo, isQuick);
  const { share, confident, method, why } = found;
  if (share < 0.004) {
    throw createEmptyError();
  }

  const cutout = await renderCutout(photo, found, isQuick ? { size: SIZE_QUICK } : {});
  return { ...cutout, share, confident, method, ...(why && { why }) };
}

async function readPhoto(file: Uint8Array, longest: number): Promise<Photo> {
  const { data, info } = await openImage(file, { limitInputPixels: 80e6 })
    .rotate()
    .toColourspace('srgb')
    .removeAlpha()
    .resize({ width: longest, height: longest, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { rgb: data, width: info.width, height: info.height };
}

async function findOrRecall(photo: Photo, isQuick: boolean): Promise<FoundGarment> {
  const key = await getTinyCopy(photo);

  const old = recent.find(
    other =>
      other.isQuick === isQuick && other.key.every((value, i) => Math.abs(value - key[i]) < 4),
  );
  if (old && hasSameShape(old.found, photo)) {
    return old.found;
  }

  const found = await findGarment(photo, findForeground, { isQuick });
  recent.unshift({ key, isQuick, found });
  recent.length = Math.min(recent.length, MOST_REMEMBERED);
  return found;
}

async function getTinyCopy({ rgb, width, height }: Photo) {
  const pixels = await openImage(rgb, { raw: { width, height, channels: 3 } })
    .resize(16, 16, { fit: 'fill' })
    .raw()
    .toBuffer();

  return new Uint8Array([...pixels, Math.round((width / height) * 60)]);
}

const hasSameShape = (found: FoundGarment, { width, height }: Photo) =>
  (found.width * height) / width - found.height < 2;
