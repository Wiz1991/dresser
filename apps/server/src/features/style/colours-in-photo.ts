import { AppError } from '@komoda/domain/app-error.ts';
import { LIGHT } from '@komoda/domain/clothes/lab.ts';
import type { Look } from '@komoda/domain/types.ts';
import { toByte } from '@komoda/garment-images/colour-space.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import type { AppContext } from '../../context.ts';

export type Spot = [x: number, y: number];

export interface Spots {
  skin: Spot;
  hair?: Spot;
  eyes?: Spot;
  white?: Spot;
}

type Light = number[];

export async function measureColours(
  photo: Buffer,
  spots: Spots,
): Promise<Pick<Look, 'skin' | 'hair' | 'eyes'>> {
  const picture = await openPicture(photo);
  const gain = spots.white ? getGainFor(getLightAt(picture, spots.white, 0.012)) : [1, 1, 1];
  const colourAt = (spot: Spot, radius: number, isEye = false) =>
    toHex(getLightAt(picture, spot, radius, isEye).map((value, channel) => value * gain[channel]));

  return {
    skin: colourAt(spots.skin, 0.018),
    ...(spots.hair && { hair: colourAt(spots.hair, 0.012) }),
    ...(spots.eyes && { eyes: colourAt(spots.eyes, 0.004, true) }),
  };
}

interface Picture {
  data: Buffer;
  width: number;
  height: number;
}

async function openPicture(photo: Buffer): Promise<Picture> {
  const { data, info } = await openImage(photo)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { data, width: info.width, height: info.height };
}

function getLightAt(picture: Picture, spot: Spot, radius: number, isEye = false): Light {
  const pixels = getPixelsAround(picture, spot, radius).sort(
    (one, other) => getBrightness(one) - getBrightness(other),
  );
  const darkest = Math.floor(pixels.length * (isEye ? 0.25 : 0.1));
  const brightest = Math.ceil(pixels.length * 0.75);
  const typical = pixels.length < 8 ? pixels : pixels.slice(darkest, brightest);
  return [0, 1, 2].map(channel => getMedian(typical.map(pixel => pixel[channel])));
}

function getPixelsAround({ data, width, height }: Picture, [x, y]: Spot, radius: number): Light[] {
  const column = Math.round(x * (width - 1));
  const row = Math.round(y * (height - 1));
  const reach = Math.max(1, Math.round(Math.min(width, height) * radius));
  const pixels: Light[] = [];

  for (let v = Math.max(0, row - reach); v <= Math.min(height - 1, row + reach); v++) {
    for (let u = Math.max(0, column - reach); u <= Math.min(width - 1, column + reach); u++) {
      const start = (v * width + u) * 3;
      pixels.push([...data.subarray(start, start + 3)].map(byte => LIGHT[byte]));
    }
  }

  return pixels;
}

const getBrightness = ([red, green, blue]: Light) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;

const getMedian = (values: number[]) =>
  values.sort((one, other) => one - other)[Math.floor(values.length / 2)];

function getGainFor(white: Light): number[] {
  if (Math.max(...white) <= 0.12) {
    return [1, 1, 1];
  }

  return white.map(value => Math.min(2.6, Math.max(0.6, 0.8 / Math.max(value, 0.02))));
}

const toHex = (light: Light) =>
  '#' + light.map(value => toByte(value).toString(16).padStart(2, '0')).join('');

const Point = z.object({ x: z.number(), y: z.number() }).nullable();

const FoundSpots = z.object({
  skin: Point,
  hair: Point,
  eye: Point,
  white: Point,
  bald: z.boolean().nullable(),
});

const FIND_SPOTS =
  'Point at places in a portrait so that software can measure colours there. x and y run from 0 to 1, from the left and from the top.';

const WHICH_SPOTS =
  'Give the middle of: an evenly lit patch of bare skin on the cheek or forehead without shine, shadow, beard or make-up; the hair on the head, away from highlights; the coloured ring of one open eye, beside the pupil; something plainly white in the same light, such as paper, a wall or a shirt, or null when nothing is. bald is true when there is no hair on the head.';

export async function findSpots(
  context: AppContext,
  photo: Buffer,
): Promise<{ at: Spots; bald?: boolean }> {
  const found = await askAI(context, {
    what: 'style:spots',
    images: [photo],
    schema: FoundSpots,
    maxTokens: 2000,
    system: FIND_SPOTS,
    text: WHICH_SPOTS,
  });

  const skin = getSpotIn(found.skin);

  if (!skin) {
    throw new AppError(
      422,
      'no_face',
      'No face found in your face photo. Take a new one in even light.',
    );
  }

  const hair = found.bald ? undefined : getSpotIn(found.hair);

  return {
    at: { skin, hair, eyes: getSpotIn(found.eye), white: getSpotIn(found.white) },
    ...(found.bald && { bald: true }),
  };
}

function getSpotIn(point: z.infer<typeof Point>): Spot | undefined {
  const isShare = (value: number) => value >= 0 && value <= 1;
  return point && isShare(point.x) && isShare(point.y) ? [point.x, point.y] : undefined;
}
