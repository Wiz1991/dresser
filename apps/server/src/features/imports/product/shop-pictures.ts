import {
  getLargerPictureUrls,
  isPictureUrl,
} from '@komoda/documents/product-pages/picture-address.ts';
import { openImage } from '@komoda/images/open-image.ts';
import type { AppContext } from '../../../context.ts';
import { safeFetch } from '../../../http/safe-fetch.ts';
import { isStorageUnavailable } from '../../../storage/storage.ts';
import { isSkin } from '../analyse-picture.ts';

const MOST_PIXELS = 80e6;
const LARGEST_FILE = 15 * 2 ** 20;
const MOST_DOWNLOADS = 6;

export async function downloadPicture(address: string, shortest: number): Promise<Buffer | null> {
  for (const larger of getLargerPictureUrls(address)) {
    try {
      const { status, body } = await safeFetch(larger, {
        accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5',
        max: LARGEST_FILE,
        timeout: 12_000,
      });
      if (status === 200 && (await hasGoodShape(body, shortest)) && !(await isSpacer(body))) {
        return body;
      }
    } catch {}
  }

  return null;
}

async function hasGoodShape(picture: Buffer, shortest: number) {
  const {
    format,
    width = 0,
    height = 0,
  } = await openImage(picture, { limitInputPixels: MOST_PIXELS }).metadata();

  const isLongStrip = width / height > 2.6 || height / width > 3.2;
  return format !== 'svg' && width >= shortest && height >= shortest && !isLongStrip;
}

async function isSpacer(picture: Buffer) {
  const { channels, isOpaque } = await openImage(picture).stats();
  return isOpaque && channels.slice(0, 3).every(channel => channel.stdev < 3);
}

export async function downloadShopPicture(
  context: AppContext,
  addresses: string[],
  options: {
    min?: number;
    max?: number;
  } = {},
): Promise<string | null> {
  const requested = [...new Set(addresses)].filter(isPictureUrl).slice(0, MOST_DOWNLOADS);
  const downloads = await Promise.all(
    requested.map(address => downloadPicture(address, options.min ?? 120)),
  );
  const pictures = downloads.filter(picture => !!picture);
  if (!pictures.length) {
    return null;
  }

  const scored = await Promise.all(
    pictures.map(async (picture, i) => {
      const plainness = await getPlainness(picture).catch(() => -9);
      return { picture, score: plainness - i * 0.04 };
    }),
  );

  const [best] = scored.sort((a, b) => b.score - a.score);

  try {
    return (await context.media.save(best.picture, 'shop', { max: options.max ?? 2000 })).id;
  } catch (error) {
    if (isStorageUnavailable(error)) {
      throw error;
    }

    return null;
  }
}

const WIDTH = 48;
const HEIGHT = 60;
const TOP = 26;

async function getPlainness(picture: Buffer) {
  const pixels = await openImage(picture, { limitInputPixels: MOST_PIXELS })
    .flatten({ background: '#fff' })
    .resize(WIDTH, HEIGHT, { fit: 'fill' })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer();

  let skin = 0;
  const edge: [red: number[], green: number[], blue: number[]] = [[], [], []];

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const at = (y * WIDTH + x) * 3;
      const colour = [pixels[at], pixels[at + 1], pixels[at + 2]];
      if (y < TOP && isSkin(colour[0], colour[1], colour[2])) {
        skin++;
      }
      if (x < 2 || y < 2 || x > WIDTH - 3 || y > HEIGHT - 3) {
        edge.forEach((values, channel) => values.push(colour[channel]));
      }
    }
  }

  const unevenness = edge.reduce((sum, values) => sum + getDeviation(values), 0) / 3;
  return -(skin / (WIDTH * TOP)) * 4 - unevenness / 40;
}

function getDeviation(values: number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const squares = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  return Math.sqrt(squares / values.length);
}
