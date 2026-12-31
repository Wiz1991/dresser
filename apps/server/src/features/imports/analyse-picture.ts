import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { rgbToLab } from '@komoda/domain/clothes/lab.ts';
import { type Bounds, getBounds } from '@komoda/domain/photos/pose.ts';
import type { GarmentType } from '@komoda/domain/types.ts';
import { getClothColourDifference } from '@komoda/garment-images/colour-space.ts';
import { countAtEdge, findBlobs } from '@komoda/garment-images/cutout/shapes.ts';
import { readRgba } from '@komoda/garment-images/pixels.ts';
import { createMask } from '@komoda/garment-images/plain-ground.ts';
import { openImage } from '@komoda/images/open-image.ts';

export type Lab = [number, number, number];

export interface PictureAnalysis {
  alone: boolean;
  skin: number;
  tint?: Lab;
  near: (colour: Lab) => number;
  why?: string;
}

const FORM: Record<string, [least: number, most: number]> = {
  top: [0.55, 1.9],
  mid: [0.55, 1.9],
  outer: [0.45, 1.8],
  bottom: [0.28, 1.35],
  full: [0.28, 1.1],
  shoes: [0.5, 3],
  head: [0.6, 2.2],
  bag: [0.45, 2.2],
};

const ANY_FORM: [number, number] = [0.28, 2.2];
const SKIN_COLOURED = 0.75;

interface Shape {
  pixels: Buffer;
  mask: Uint8Array;
  width: number;
  height: number;
  box: Bounds;
}

export async function analysePicture(
  picture: Buffer,
  type?: GarmentType,
): Promise<PictureAnalysis> {
  const {
    data: pixels,
    width,
    height,
  } = await readRgba(
    openImage(picture, { limitInputPixels: 80e6 })
      .rotate()
      .resize({ width: 260, height: 260, fit: 'inside' })
      .toColourspace('srgb'),
  );

  const mask = createMask(pixels, width, height);
  const box = getBounds(mask, width, height);
  if (!box) {
    return { alone: false, skin: 0, near: () => 0, why: 'nothing' };
  }

  const shape: Shape = { pixels, mask, width, height, box };
  const { colours, count, skin, skinAtTop } = getColours(shape);
  const why = getNotAloneReason(shape, { count, skin, skinAtTop }, type);

  return {
    alone: !why,
    skin: why || skin < SKIN_COLOURED ? skin : 0,
    tint: getMedianColour(colours),
    near: colour =>
      colours.filter(one => getClothColourDifference(one, colour) < 9).length /
      (colours.length || 1),
    ...(why && { why }),
  };
}

interface Measured {
  count: number;
  skin: number;
  skinAtTop: number;
}

function getNotAloneReason(shape: Shape, { count, skin, skinAtTop }: Measured, type?: GarmentType) {
  const { mask, width, height, box } = shape;
  const garmentSlot = type && getSlot({ type });
  const isShoes = garmentSlot === 'shoes';

  if (countAtEdge(mask, width, height) > (width + height) * 0.012) {
    return 'cut off';
  }

  const fill = count / (width * height);
  if (fill < 0.04 || fill > 0.8) {
    return 'size';
  }

  const [largest, second = 0] = findBlobs(mask, width, height)
    .list.slice(1)
    .map(piece => piece.n)
    .sort((a, b) => b - a);
  if ((largest + (isShoes ? second : 0)) / count < 0.9) {
    return 'several';
  }
  if (skin < SKIN_COLOURED && (skin > 0.012 || skinAtTop > 0.03)) {
    return 'skin';
  }
  if (getOutlineSymmetry(shape) < (isShoes ? 0.55 : 0.8)) {
    return 'lopsided';
  }
  if (getColourAsymmetry(shape) > 0.3) {
    return 'colours';
  }

  const [least, most] = FORM[garmentSlot ?? ''] ?? ANY_FORM;
  const form = box.w / box.h;
  return form < least || form > most ? 'form' : undefined;
}

const getColourAt = (pixels: Buffer, i: number) =>
  rgbToLab(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);

export function isSkin(red: number, green: number, blue: number) {
  const cb = 128 - 0.169 * red - 0.331 * green + 0.5 * blue;
  const cr = 128 + 0.5 * red - 0.419 * green - 0.081 * blue;
  return red > 80 && cr > 138 && cr < 172 && cb > 85 && cb < 125 && red - blue > 25;
}

function getColours({ pixels, mask, width, box }: Shape) {
  const colours: Lab[] = [];
  let count = 0;
  let skin = 0;
  let topCount = 0;
  let topSkin = 0;

  for (let y = box.y; y < box.y + box.h; y++) {
    const isTop = y < box.y + box.h * 0.22;

    for (let x = box.x; x < box.x + box.w; x++) {
      const i = y * width + x;
      if (!mask[i]) {
        continue;
      }

      const skinHere = isSkin(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]) ? 1 : 0;
      count++;
      skin += skinHere;

      if (isTop) {
        topCount++;
        topSkin += skinHere;
      }

      if ((x + y) % 3 === 0) {
        colours.push(getColourAt(pixels, i));
      }
    }
  }

  return { colours, count, skin: skin / count, skinAtTop: topSkin / (topCount || 1) };
}

export function getMedianColour(colours: Lab[]): Lab {
  const middle = (channel: number) => {
    const values = colours.map(colour => colour[channel]).sort((a, b) => a - b);
    return values[values.length >> 1];
  };

  return [middle(0), middle(1), middle(2)];
}

function getOutlineSymmetry({ mask, width, box }: Shape) {
  let both = 0;
  let either = 0;

  for (let y = box.y; y < box.y + box.h; y++) {
    const rowStart = y * width + box.x;

    for (let x = 0; x < box.w; x++) {
      const left = mask[rowStart + x];
      const right = mask[rowStart + box.w - 1 - x];
      if (left || right) {
        either++;
      }
      if (left && right) {
        both++;
      }
    }
  }

  return both / either;
}

const GRID = 8;

function getColourAsymmetry({ pixels, mask, width, box }: Shape) {
  const cells = Array.from({ length: GRID * GRID }, () => ({
    sum: [0, 0, 0] as Lab,
    count: 0,
  }));

  for (let y = box.y; y < box.y + box.h; y++) {
    const row = Math.floor(((y - box.y) * GRID) / box.h);

    for (let x = box.x; x < box.x + box.w; x++) {
      const i = y * width + x;
      if (!mask[i]) {
        continue;
      }

      const cell = cells[row * GRID + Math.floor(((x - box.x) * GRID) / box.w)];
      const colour = getColourAt(pixels, i);
      cell.sum[0] += colour[0];
      cell.sum[1] += colour[1];
      cell.sum[2] += colour[2];
      cell.count++;
    }
  }

  const leastCount = ((box.w * box.h) / GRID / GRID) * 0.5;

  const getMean = ({ sum, count }: (typeof cells)[number]): Lab => [
    sum[0] / count,
    sum[1] / count,
    sum[2] / count,
  ];

  const differences: number[] = [];

  for (let row = 0; row < GRID; row++) {
    for (let column = 0; column < GRID / 2; column++) {
      const left = cells[row * GRID + column];
      const right = cells[row * GRID + GRID - 1 - column];
      if (left.count >= leastCount && right.count >= leastCount) {
        differences.push(getClothColourDifference(getMean(left), getMean(right)));
      }
    }
  }

  if (differences.length <= 5) {
    return 0;
  }

  return differences.filter(difference => difference > 11).length / differences.length;
}
