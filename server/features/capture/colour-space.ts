import {
  convertLab65ToRgb,
  convertLrgbToRgb,
  differenceCiede2000,
  formatHex,
  modeLab65,
  modeRgb,
  useMode,
} from 'culori/fn';
import { type Lab, rgbToLab } from '../../../domain/clothes/lab.ts';

export interface Swatch {
  lab: Lab;
  share: number;
}

useMode(modeRgb);
useMode(modeLab65);

const getByte = (value: number) => Math.round(255 * Math.min(1, Math.max(0, value)));
export const toByte = (light: number) => getByte(convertLrgbToRgb({ r: light, g: 0, b: 0 }).r);

export const toNamedColour = ([l, a, b]: Lab) => ({ mode: 'lab65' as const, l, a, b });

export function labToRgb(colour: Lab): [number, number, number] {
  const { r, g, b } = convertLab65ToRgb(toNamedColour(colour));
  return [getByte(r), getByte(g), getByte(b)];
}

export const labToHex = (colour: Lab) => formatHex(convertLab65ToRgb(toNamedColour(colour)));

const ciede2000 = differenceCiede2000();
const ciede2000OfCloth = differenceCiede2000(2);

export const getColourDifference = (one: Lab, other: Lab) =>
  ciede2000(toNamedColour(one), toNamedColour(other));

export const getClothColourDifference = (one: Lab, other: Lab) =>
  ciede2000OfCloth(toNamedColour(one), toNamedColour(other));

export function toLab(pixels: Uint8Array, count: number, step = 3): Float32Array {
  const all = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const at = i * step;
    all.set(rgbToLab(pixels[at], pixels[at + 1], pixels[at + 2]), i * 3);
  }

  return all;
}

export const getClothDistance = (
  one: ArrayLike<number>,
  other: ArrayLike<number>,
  oneAt = 0,
  otherAt = 0,
) =>
  Math.hypot(
    (one[oneAt] - other[otherAt]) * 0.45,
    one[oneAt + 1] - other[otherAt + 1],
    one[oneAt + 2] - other[otherAt + 2],
  );

interface Bin {
  count: number;
  L: number;
  a: number;
  b: number;
}

function getColourBins(lab: Float32Array, use: (pixel: number) => boolean): Bin[] {
  const bins = new Map<number, Bin>();

  for (let i = 0; i < lab.length / 3; i++) {
    if (!use(i)) {
      continue;
    }

    const L = lab[i * 3];
    const a = lab[i * 3 + 1];
    const b = lab[i * 3 + 2];
    const key = (((L / 7) | 0) << 16) | ((((a + 128) / 6) | 0) << 8) | (((b + 128) / 6) | 0);
    let bin = bins.get(key);

    if (!bin) {
      bin = { count: 0, L: 0, a: 0, b: 0 };
      bins.set(key, bin);
    }

    bin.count++;
    bin.L += L;
    bin.a += a;
    bin.b += b;
  }

  return [...bins.values()].sort((one, other) => other.count - one.count);
}

export function getPalette(
  lab: Float32Array,
  use: (pixel: number) => boolean,
  merge = 12,
  max = 6,
): Swatch[] {
  const bins = getColourBins(lab, use);
  const colours: { lab: Lab; count: number }[] = [];

  for (const { count, L, a, b } of bins) {
    const mean: Lab = [L / count, a / count, b / count];
    let nearest: (typeof colours)[number] | undefined;
    let nearestDistance = merge;

    for (const colour of colours) {
      const distance = getClothDistance(colour.lab, mean);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = colour;
      }
    }

    if (!nearest) {
      colours.push({ lab: mean, count });
      continue;
    }

    const before = nearest.count;
    const together = before + count;

    nearest.lab = nearest.lab.map(
      (value, axis) => (value * before + mean[axis] * count) / together,
    ) as Lab;

    nearest.count = together;
  }

  const total = bins.reduce((sum, bin) => sum + bin.count, 0);

  return colours
    .sort((one, other) => other.count - one.count)
    .slice(0, max)
    .map(colour => ({ lab: colour.lab, share: colour.count / Math.max(1, total) }));
}
