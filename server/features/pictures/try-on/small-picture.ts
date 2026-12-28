// Small copies of the photo and the result, and the person in them.

import sharp from 'sharp';
import { type Lab, lab } from '../../../../domain/clothes/lab.ts';
import { type Bounds, standing } from '../../../../domain/photos/pose.ts';
import { rgbaOf } from '../../capture/pixels.ts';

/** A small RGBA copy, upright, quick to compare. */
export interface SmallPicture {
  data: Buffer;
  width: number;
  height: number;
}
/** With a width it is stretched to fit, else the proportions stay. */
export const smallPicture = (
  picture: Buffer,
  height: number,
  width?: number,
): Promise<SmallPicture> =>
  rgbaOf(
    sharp(picture)
      .rotate()
      .resize(width ? { width, height, fit: 'fill' } : { height }),
  );

export function colourAt({ data, width }: SmallPicture, x: number, y: number): Lab {
  const i = (y * width + x) * 4;
  return lab(data[i], data[i + 1], data[i + 2]);
}

export interface Person {
  /** 1 on the person */
  mask: Uint8Array;
  box: Bounds;
}
/** The person against a calm background. Null when it is too busy to say, or when nobody is there. */
export function findPerson({ data, width, height }: SmallPicture): Person | null {
  const seen = standing(data, width, height);
  return seen.k === 'person' ? { mask: seen.m, box: seen.b } : null;
}
