import { type Lab } from '../../../../domain/clothes/lab.ts';
import { getColourDifference, getPalette } from '../colour-space.ts';
import { isEven } from './paper.ts';
import {
  type Blob,
  countOn,
  findBlobs,
  getFillShare,
  isEnclosed,
  toInverseMask,
  toMask,
} from './shapes.ts';

const CLEARLY_OPEN = 0.3;

interface Pieces {
  main?: Blob;
  paper?: Lab;
  hasOthers: boolean;
}

export function keepOneGarment(
  garment: Float32Array,
  lab: Float32Array,
  width: number,
  height: number,
): Pieces {
  const on = toMask(garment);
  const { id, list } = findBlobs(on, width, height);
  const largest = getLargest(list);
  const main = list[largest];
  const keep = new Set([largest]);
  const pieces: Pieces = { hasOthers: false, ...(largest && { main }) };
  const getColour = (own: number) =>
    getPalette(lab, i => id[i] === own, 14, 1)[0]?.lab ?? ([0, 0, 0] as Lab);

  for (let k = 1; largest && k < list.length; k++) {
    const piece = list[k];
    const size = piece.n / main.n;
    if (k === largest || size < 0.004) {
      continue;
    }

    const colour = getColour(k);

    if (size < 0.7 && couldBePaper(piece, colour) && isEven(lab, id, k, piece, width)) {
      pieces.paper = colour;
    } else if (size > 0.5 && getColourDifference(colour, getColour(largest)) < 16) {
      keep.add(k);
    } else if (size < 0.2 && isNextTo(main, piece)) {
      keep.add(k);
    } else if (size > 0.3) {
      pieces.hasOthers = true;
    }
  }

  for (let i = 0; i < garment.length; i++) {
    if (on[i] && !keep.has(id[i])) {
      garment[i] = 0;
    }
  }

  return pieces;
}

export function keepLargestPiece(garment: Float32Array, width: number, height: number) {
  const { id, list } = findBlobs(toMask(garment), width, height);
  const largest = getLargest(list);

  for (let i = 0; i < garment.length; i++) {
    if (id[i] !== largest) {
      garment[i] = 0;
    }
  }
}

function getLargest(list: Blob[]) {
  let largest = 0;

  for (let k = 1; k < list.length; k++) {
    if (!largest || list[k].n > list[largest].n) {
      largest = k;
    }
  }

  return largest;
}

const couldBePaper = (piece: Blob, [lightness, a, b]: Lab) =>
  lightness > 62 && Math.hypot(a, b) < 16 && getFillShare(piece) > 0.6;

function isNextTo(main: Blob, piece: Blob) {
  const gapX = Math.max(piece.x0 - main.x1, main.x0 - piece.x1, 0);
  const gapY = Math.max(piece.y0 - main.y1, main.y0 - piece.y1, 0);
  const length = Math.max(main.x1 - main.x0, main.y1 - main.y0);
  return Math.hypot(gapX, gapY) < length * 0.035;
}

export function fillPinholes(garment: Float32Array, width: number, height: number): number {
  const off = toInverseMask(garment);
  const area = off.length - countOn(off);
  const { id, list } = findBlobs(off, width, height);
  const isPinhole = list.map(
    (hole, k) => k > 0 && hole.n < area * 0.0006 && isEnclosed(hole, width, height),
  );

  for (let i = 0; i < garment.length; i++) {
    if (isPinhole[id[i]]) {
      garment[i] = 1;
    }
  }

  return area;
}

export function fillFaintPatches(alpha: Float32Array, width: number, height: number) {
  const isFaint = Uint8Array.from(alpha, cover => (cover < 1 ? 1 : 0));
  const { id, list } = findBlobs(isFaint, width, height);
  const isGap = new Uint8Array(list.length);

  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < CLEARLY_OPEN) {
      isGap[id[i]] = 1;
    }
  }

  for (let i = 0; i < alpha.length; i++) {
    const patch = list[id[i]];
    if (isFaint[i] && patch && !isGap[id[i]] && isEnclosed(patch, width, height)) {
      alpha[i] = 1;
    }
  }
}
