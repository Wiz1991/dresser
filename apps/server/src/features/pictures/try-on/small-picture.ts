import { type Lab, rgbToLab } from '@komoda/domain/clothes/lab.ts';
import { type Bounds, measurePose } from '@komoda/domain/photos/pose.ts';
import { readRgba } from '@komoda/garment-images/pixels.ts';
import { openImage } from '@komoda/images/open-image.ts';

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
    openImage(picture)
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
