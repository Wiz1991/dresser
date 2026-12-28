import type { GarmentFit, Item } from '../../../../domain/types.ts';
import { findOutline, type Measure } from './garment-outlines.ts';

interface MeasureGuide {
  name: string;
  how: string;
  isAround?: boolean;
  most: number;
}

export const MEASURE_GUIDES: Record<Measure, MeasureGuide> = {
  chest: { name: 'Chest', how: 'Armpit to armpit', most: 90 },
  shoulder: { name: 'Shoulders', how: 'Seam to seam', most: 80 },
  length: { name: 'Length', how: 'Shoulder to hem', most: 170 },
  sleeve: { name: 'Sleeve', how: 'Shoulder seam to cuff', most: 95 },
  waist: { name: 'Waist', how: 'Across the top', isAround: true, most: 75 },
  hip: { name: 'Hips', how: 'Across the widest part', isAround: true, most: 85 },
  rise: { name: 'Rise', how: 'Crotch to waistband', most: 50 },
  inseam: { name: 'Leg', how: 'Crotch to hem', most: 110 },
  hem: { name: 'Hem', how: 'Across one leg', most: 45 },
};

export const getMeasureLetter = (index: number) => 'ABCDEFG'[index];

export const canMeasure = (item: Pick<Item, 'type'>) => !!findOutline(item.type);

export const listMeasures = (item: Pick<Item, 'type'>) =>
  Object.keys(findOutline(item.type)?.lines ?? {}) as Measure[];

export function listMeasurements({ fit }: Pick<Item, 'fit'>) {
  const measures = Object.keys(MEASURE_GUIDES) as Measure[];

  return measures.flatMap(measure => {
    const size = fit?.[measure];
    return size ? [{ name: MEASURE_GUIDES[measure].name, size }] : [];
  });
}

export const keepFilledIn = (fit: GarmentFit = {}): GarmentFit =>
  Object.fromEntries(Object.entries(fit).filter(([, size]) => size));

const halve = (size: number) => Math.round(size * 5) / 10;

export function toTape(measure: Measure, stored: number | undefined) {
  if (stored === undefined || !MEASURE_GUIDES[measure].isAround) {
    return stored;
  }

  return halve(stored);
}

export function fromTape(measure: Measure, onTape: number | undefined) {
  if (onTape === undefined) {
    return undefined;
  }

  return MEASURE_GUIDES[measure].isAround ? onTape * 2 : onTape;
}

export function suggestHalf(measure: Measure, stored: number | undefined) {
  const guide = MEASURE_GUIDES[measure];
  const onTape = toTape(measure, stored);
  if (stored === undefined || onTape === undefined || onTape <= guide.most) {
    return null;
  }

  const half = halve(onTape);
  return { onTape: half, kept: guide.isAround ? stored / 2 : half };
}
