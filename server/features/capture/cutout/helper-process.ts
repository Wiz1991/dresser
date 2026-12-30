import sharp from 'sharp';
import { EMPTY, type FoundGarment, findGarment, type Photo } from './find-garment.ts';
import { loadModel } from './model.ts';
import type { Cutout } from './render.ts';
import { renderCutout } from './render.ts';

interface Remembered {
  key: Uint8Array;
  isQuick: boolean;
  found: FoundGarment;
}

const recent: Remembered[] = [];
const MOST_REMEMBERED = 3;
const LONGEST_SIDE = Number(process.env.DRESSER_CUTOUT_SIDE ?? 3200);
const LONGEST_SIDE_QUICK = 1024;
const SIZE_QUICK = 0.4;

async function work(file: Uint8Array, isQuick: boolean): Promise<Cutout> {
  const photo = await readPhoto(file, isQuick ? LONGEST_SIDE_QUICK : LONGEST_SIDE);
  const found = await findOrRecall(photo, isQuick);
  const { share, confident, method, why } = found;
  if (share < 0.004) {
    throw new Error(EMPTY);
  }

  const cutout = await renderCutout(photo, found, isQuick ? { size: SIZE_QUICK } : {});
  return { ...cutout, share, confident, method, ...(why && { why }) };
}

async function readPhoto(file: Uint8Array, longest: number): Promise<Photo> {
  const { data, info } = await sharp(file, { limitInputPixels: 80e6 })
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

  const found = await findGarment(photo, await loadModel(), { isQuick });
  recent.unshift({ key, isQuick, found });
  recent.length = Math.min(recent.length, MOST_REMEMBERED);
  return found;
}

async function getTinyCopy({ rgb, width, height }: Photo) {
  const pixels = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .resize(16, 16, { fit: 'fill' })
    .raw()
    .toBuffer();

  return new Uint8Array([...pixels, Math.round((width / height) * 60)]);
}

const hasSameShape = (found: FoundGarment, { width, height }: Photo) =>
  (found.width * height) / width - found.height < 2;

export interface Ask {
  id: number;
  photo: Uint8Array;
  isQuick?: boolean;
}

export interface Reply {
  id: number;
  ok?: Cutout;
  error?: string;
}

export async function answer({ id, photo, isQuick = false }: Ask): Promise<Reply> {
  try {
    return { id, ok: await work(photo, isQuick) };
  } catch (error) {
    return { id, error: String((error as Error)?.message ?? error) };
  }
}

sharp.cache(false);
sharp.concurrency(2);
process.on('disconnect', () => process.exit(0));

process.on('message', async (ask: Ask) => {
  process.send!(await answer(ask));
});
