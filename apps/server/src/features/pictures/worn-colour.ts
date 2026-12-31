import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { type Lab } from '@komoda/domain/clothes/lab.ts';
import type { Item } from '@komoda/domain/types.ts';
import { getPalette, toLab } from '@komoda/garment-images/colour-space.ts';
import { createMask } from '@komoda/garment-images/plain-ground.ts';
import type { Check } from './check.ts';
import { getSmallPicture } from './try-on/small-picture.ts';

interface Pixels {
  data: Buffer;
  width: number;
  height: number;
  lab: Float32Array;
}

interface WornGarment {
  name: string;
  picture: Buffer;
}

export const COLOUR_CHECK = 'Colour';
const HEIGHT = 320;
const ROOM_LIGHT = 20;
const LIGHTNESS_WEIGHT = 0.6;
const CHANGED = 9;
const LEAST_CHANGED = 0.02;
const LEAST_SHARE = 0.1;
const SAME_CLOTH = 12;
const FARTHEST = 7.5;

async function readPixels(picture: Buffer, width?: number): Promise<Pixels> {
  const pixels = await getSmallPicture(picture, HEIGHT, width);
  return { ...pixels, lab: toLab(pixels.data, pixels.width * pixels.height, 4) };
}

const getColourAt = ({ lab }: Pixels, pixel: number): Lab => [
  lab[pixel * 3],
  lab[pixel * 3 + 1],
  lab[pixel * 3 + 2],
];

function getDistance(one: Lab, other: Lab) {
  const lightness = Math.max(0, Math.abs(one[0] - other[0]) - ROOM_LIGHT) * LIGHTNESS_WEIGHT;
  return Math.hypot(lightness, one[1] - other[1], one[2] - other[2]);
}

const UPPER = ['base', 'full', 'top', 'mid', 'outer'];

export function getVisibleGarments(items: Item[]): Item[] {
  const upper = items
    .filter(item => UPPER.includes(getSlot(item)))
    .sort((a, b) => UPPER.indexOf(getSlot(b)) - UPPER.indexOf(getSlot(a)));
  const bottoms = items.filter(item => getSlot(item) === 'bottom');
  const coat = items.some(item => item.type === 'coat');
  return [...upper.slice(0, 1), ...(coat ? [] : bottoms)];
}

export async function getMainClothColour(picture: Buffer): Promise<Lab | null> {
  const { data, width, height, lab } = await readPixels(picture);
  const mask = createMask(data, width, height);
  return getPalette(lab, pixel => !!mask[pixel], SAME_CLOTH, 1)[0]?.lab ?? null;
}

async function getNewClothing(before: Buffer, after: Buffer): Promise<Lab[]> {
  const old = await readPixels(before);
  const result = await readPixels(after, old.width);
  const changed: Lab[] = [];

  for (let pixel = 0; pixel < old.width * old.height; pixel++) {
    const colour = getColourAt(result, pixel);
    if (getDistance(getColourAt(old, pixel), colour) > CHANGED) {
      changed.push(colour);
    }
  }

  return changed.length < old.width * old.height * LEAST_CHANGED ? [] : changed;
}

function getDistanceTo(clothing: Lab[], requested: Lab) {
  const distances = clothing.map(colour => getDistance(colour, requested)).sort((a, b) => a - b);
  return distances[Math.floor(distances.length * LEAST_SHARE)];
}

export async function checkWornColours(
  before: Buffer,
  after: Buffer,
  garments: WornGarment[],
): Promise<Check | null> {
  const clothing = garments.length ? await getNewClothing(before, after) : [];
  if (!clothing.length) {
    return null;
  }

  const wrong: string[] = [];

  for (const { name, picture } of garments) {
    const requested = await getMainClothColour(picture);
    if (requested && getDistanceTo(clothing, requested) > FARTHEST) {
      wrong.push(name);
    }
  }

  return {
    name: COLOUR_CHECK,
    ok: !wrong.length,
    ...(wrong.length && { note: `The colour of the ${wrong.join(' and the ')} is off.` }),
  };
}
