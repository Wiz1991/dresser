import type { Item } from '../../../../domain/types.ts';
import { lightness, shadeColour } from '../art/colour.ts';
import type { FullBody, Landmarks } from './body.ts';
import type { Point } from './paths.ts';
import type { FullFit } from './typical-fit.ts';

type MeasuredPart = 'Chest' | 'Shoulders' | 'Sleeves' | 'Waist' | 'Hips' | 'Leg';

export interface DrawnGarment {
  back?: string;
  front?: string;
  cloth: string[];
  details: string;
  notes: Partial<Record<MeasuredPart, [number, number]>>;
}

export interface GarmentInput {
  item: Pick<Item, 'type' | 'art'>;
  fit: FullFit;
  body: FullBody;
  marks: Landmarks;
  colour: string;
  isOpen: boolean;
}

export interface Shades {
  base: string;
  dark: string;
  light: string;
  button: string;
}

export const makeShades = (colour: string): Shades => ({
  base: colour,
  dark: shadeColour(colour, -0.14),
  light: shadeColour(colour, 0.07),
  button: lightness(colour) > 0.6 ? '#f3efe5' : shadeColour(colour, -0.5),
});

const LONGEST_SHORT = 40;
export const isShortLimb = (length: number) => length <= LONGEST_SHORT;

export const stretchTo = (bodyHalf: number, garment: number, body: number) =>
  bodyHalf * Math.max(0.985, garment / body);

export const dropCorners = (points: Point[]): Point[] => points.map(([x, y]) => [x, y]);
