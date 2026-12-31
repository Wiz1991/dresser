import { type Lab } from '@komoda/domain/clothes/lab.ts';
import { openImage } from '@komoda/images/open-image.ts';
import {
  getClothColourDifference,
  getClothDistance,
  getPalette,
  labToRgb,
  toLab,
} from './colour-space.ts';
import { readRgba } from './pixels.ts';

const ANOTHER_COLOUR = 12;
const JUST_VISIBLE = 1.5;
const SAME_CLOTH = 12;
const SMALLEST_SHARE = 0.06;

interface Pixels {
  data: Buffer;
  width: number;
  height: number;
  lab: Float32Array;
}

interface Cloth {
  centre: Lab;
  lit: Lab;
  share: number;
}

interface Move {
  centre: Lab;
  by: Lab;
}

async function readPixels(picture: Buffer, width?: number): Promise<Pixels> {
  const pixels = await readRgba(openImage(picture).resize({ width, withoutEnlargement: true }));
  return { ...pixels, lab: toLab(pixels.data, pixels.width * pixels.height, 4) };
}

const getMiddle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];

function litColour(lab: Float32Array, members: number[]): Lab {
  const byLight = members.sort((a, b) => lab[a * 3] - lab[b * 3]);
  const lit = byLight.slice(byLight.length * 0.45, byLight.length * 0.85 + 1);
  return [0, 1, 2].map(channel => getMiddle(lit.map(i => lab[i * 3 + channel]))) as Lab;
}

function getCloths({ data, lab }: Pixels): Cloth[] {
  const isSolid = (i: number) => data[i * 4 + 3] > 250;

  return getPalette(lab, isSolid, SAME_CLOTH, 5)
    .filter(swatch => swatch.share > SMALLEST_SHARE)
    .flatMap(swatch => {
      const members: number[] = [];

      for (let i = 0; i < lab.length / 3; i++) {
        if (isSolid(i) && getClothDistance(lab, swatch.lab, i * 3) < SAME_CLOTH) {
          members.push(i);
        }
      }

      return members.length
        ? [{ centre: swatch.lab, lit: litColour(lab, members), share: swatch.share }]
        : [];
    });
}

const getNearestCloth = (cloth: Cloth, others: Cloth[]) =>
  others.reduce((best, other) =>
    getClothColourDifference(cloth.lit, other.lit) < getClothColourDifference(cloth.lit, best.lit)
      ? other
      : best,
  );

const isWhite = ([lightness, a, b]: Lab) => lightness > 62 && Math.hypot(a, b) < 12;

const isBlack = ([lightness, a, b]: Lab) => lightness < 18 && Math.hypot(a, b) < 6;

function getMovesBetween(made: Cloth[], real: Cloth[]): Move[] | null {
  const moves: Move[] = [];

  for (const [rank, cloth] of made.entries()) {
    const target = getNearestCloth(cloth, real);

    if (getClothColourDifference(cloth.lit, target.lit) > ANOTHER_COLOUR) {
      if (rank === 0) {
        return null;
      }

      continue;
    }

    const stays = [isWhite, isBlack].some(is => is(cloth.lit) && is(target.lit));
    const by = [0, 1, 2].map(channel => (stays ? 0 : target.lit[channel] - cloth.lit[channel]));
    moves.push({ centre: cloth.centre, by: by as Lab });
  }

  return moves;
}

function getShift(colour: Lab, moves: Move[]): Lab {
  const shift: Lab = [0, 0, 0];
  let total = 0;

  for (const { centre, by } of moves) {
    const distance = Math.hypot(
      (colour[0] - centre[0]) * 0.25,
      colour[1] - centre[1],
      colour[2] - centre[2],
    );

    const weight = Math.exp(-((distance / SAME_CLOTH) ** 2));
    total += weight;

    for (let channel = 0; channel < 3; channel++) {
      shift[channel] += weight * by[channel];
    }
  }

  return shift.map(value => value / Math.max(1, total)) as Lab;
}

function repaint({ data, lab }: Pixels, moves: Move[]) {
  for (let i = 0; i < lab.length / 3; i++) {
    if (!data[i * 4 + 3]) {
      continue;
    }

    const colour: Lab = [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]];
    const shift = getShift(colour, moves);
    const lightness = Math.max(0, Math.min(100, colour[0] + shift[0]));
    data.set(labToRgb([lightness, colour[1] + shift[1], colour[2] + shift[2]]), i * 4);
  }
}

export async function matchClothColour(
  real: Buffer,
  made: Buffer,
): Promise<{ image: Buffer; moved: number } | null> {
  const realCloths = getCloths(await readPixels(real, 400));
  const madeCloths = getCloths(await readPixels(made, 400));
  if (!realCloths.length || !madeCloths.length) {
    return null;
  }

  const moves = getMovesBetween(madeCloths, realCloths);
  if (!moves) {
    return null;
  }

  const distances = madeCloths.map(cloth => {
    const distance = getClothColourDifference(cloth.lit, getNearestCloth(cloth, realCloths).lit);
    return distance > ANOTHER_COLOUR ? 0 : distance;
  });
  if (Math.max(...distances) < JUST_VISIBLE) {
    return null;
  }

  const pixels = await readPixels(made);
  repaint(pixels, moves);

  const image = await openImage(pixels.data, {
    raw: { width: pixels.width, height: pixels.height, channels: 4 },
  })
    .png()
    .toBuffer();

  return { image, moved: distances[0] };
}
