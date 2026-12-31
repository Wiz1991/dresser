import { type Fault, measurePose } from '@komoda/domain/photos/pose.ts';
import type { BodyPhoto, BodySide } from '@komoda/domain/types.ts';
import { getQuantile } from '@komoda/garment-images/statistics.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { getSmallPicture } from './small-picture.ts';

const MOST_USEFUL: BodyPhoto['kind'][] = ['studio', 'front', 'threequarter', 'side', 'back'];

export const getBestPhoto = (photos: BodyPhoto[]): BodyPhoto | undefined =>
  photos
    .filter(photo => photo.kind !== 'face')
    .sort((a, b) => MOST_USEFUL.indexOf(a.kind) - MOST_USEFUL.indexOf(b.kind) || b.at - a.at)[0];

const ADVICE: Record<Fault, string> = {
  small: 'It is too small. Use the original photo, not a preview.',
  upright: 'Hold the phone upright so your whole height is in the picture.',
  dark: 'It is too dark. Turn towards a window.',
  bright: 'It is too bright. Move out of direct light.',
  blur: 'It isn’t sharp. Wipe the lens and hold still, or use the timer.',
  nobody: 'Komoda can’t see anybody in it. Stand in front of a plain wall.',
  far: 'You are too far away. Fill most of the height.',
  head: 'The top of your head is cut off. Step back a little.',
  feet: 'Your feet are cut off. Step back a little.',
};

export const getPhotoProblems = async (photo: Buffer, kind: BodySide) =>
  (await getPhotoFaults(photo, kind)).map(fault => ADVICE[fault]);

export async function getPhotoFaults(photo: Buffer, kind: BodySide): Promise<Fault[]> {
  const isFace = kind === 'face';
  const upright = await openImage(photo).rotate().toBuffer();
  const { width, height } = await openImage(upright).metadata();
  const grey = await getGreyCopy(upright);

  const faults = [
    ...getSizeFaults(width!, height!, isFace),
    getLightFault(grey.data),
    isBlurred(grey) && ('blur' as const),
    !isFace && (await standingFault(photo)),
  ];

  return faults.filter(fault => !!fault) as Fault[];
}

function getSizeFaults(width: number, height: number, isFace: boolean): Fault[] {
  const isSmall = Math.max(width, height) < (isFace ? 500 : 900) || Math.min(width, height) < 400;
  const isLying = !isFace && height < width * 1.15;
  return [...(isSmall ? ['small' as const] : []), ...(isLying ? ['upright' as const] : [])];
}

interface GreyCopy {
  data: Buffer;
  width: number;
  height: number;
}

async function getGreyCopy(upright: Buffer): Promise<GreyCopy> {
  const { data, info } = await openImage(upright)
    .resize({ width: 480, height: 480, fit: 'inside' })
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { data, width: info.width, height: info.height };
}

function getLightFault(grey: Buffer): Fault | null {
  let sum = 0;
  let black = 0;
  let burnt = 0;

  for (const value of grey) {
    sum += value;

    if (value < 22) {
      black++;
    }
    if (value > 252) {
      burnt++;
    }
  }

  const total = grey.length;
  if (sum / total < 52 || black / total > 0.55) {
    return 'dark';
  }

  return burnt / total > 0.4 ? 'bright' : null;
}

function isBlurred({ data, width, height }: GreyCopy) {
  const edges: number[] = [];

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;

      edges.push(
        Math.abs(4 * data[i] - data[i - 1] - data[i + 1] - data[i - width] - data[i + width]),
      );
    }
  }

  return edges.length > 0 && getQuantile(edges, 0.995) < 26;
}

async function standingFault(photo: Buffer): Promise<Fault | null> {
  const small = await getSmallPicture(photo, 320);
  const seen = measurePose(small.data, small.width, small.height);
  if (seen.k !== 'person') {
    return seen.k === 'nobody' ? 'nobody' : null;
  }

  const { y: top, h: height } = seen.b;
  if (height < small.height * 0.6) {
    return 'far';
  }
  if (top <= 1) {
    return 'head';
  }

  return top + height >= small.height - 1 ? 'feet' : null;
}
