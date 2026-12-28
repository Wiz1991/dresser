import sharp from 'sharp';
import { type Lab, rgbToLab } from '../../../../domain/clothes/lab.ts';
import { type Bounds, measurePose } from '../../../../domain/photos/pose.ts';
import { readRgba } from '../../capture/pixels.ts';

export interface SmallPicture {
  data: Buffer;
  width: number;
  height: number;
}

export const getSmallPicture = (
  picture: Buffer,
  height: number,
  width?: number,
): Promise<SmallPicture> =>
  readRgba(
    sharp(picture)
      .rotate()
      .resize(width ? { width, height, fit: 'fill' } : { height }),
  );

export function getColourAt({ data, width }: SmallPicture, x: number, y: number): Lab {
  const i = (y * width + x) * 4;
  return rgbToLab(data[i], data[i + 1], data[i + 2]);
}

export interface Person {
  mask: Uint8Array;
  box: Bounds;
}

export function findPerson({ data, width, height }: SmallPicture): Person | null {
  const seen = measurePose(data, width, height);
  return seen.k === 'person' ? { mask: seen.m, box: seen.b } : null;
}
