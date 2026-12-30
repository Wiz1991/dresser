import pLimit from 'p-limit';
import sharp from 'sharp';
import { type Lab } from '../../../../domain/clothes/lab.ts';
import { getPalette, toLab } from '../colour-space.ts';
import { type Flooded, floodBackground } from './flood.ts';
import { fillPinholes, keepLargestPiece, keepOneGarment } from './garment-pieces.ts';
import { getNearestDistance, type Look, mergeMasks } from './merge-masks.ts';
import { type Infer, MODEL_SIDE } from './model.ts';
import { findStrayPaper } from './paper.ts';
import {
  type Blobs,
  countAtEdge,
  countOn,
  countTouchedSides,
  findBlobs,
  getOverlap,
  growShape,
  resample,
  toMask,
} from './shapes.ts';

const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function hasSheetInside(
  garment: Float32Array,
  lab: Float32Array,
  width: number,
  height: number,
): boolean {
  const on = toMask(garment);
  const size = Math.min(width, height);
  const near = growShape(on, width, height, Math.round(size * 0.012));
  const ground = getPalette(lab, i => !near[i], 12, 8).filter(colour => colour.share > 0.07);
  if (!ground.length) {
    return false;
  }

  const likeGround = new Uint8Array(on.length);
  let alike = 0;
  let area = 0;

  for (let i = 0; i < on.length; i++) {
    if (on[i]) {
      area++;

      if (getNearestDistance(lab, i, ground) < 13) {
        likeGround[i] = 1;
        alike++;
      }
    }
  }

  if (alike < area * 0.004) {
    return false;
  }

  const patches = findBlobs(likeGround, width, height);
  const gap = Math.max(4, Math.round(size * 0.008));
  const { tries, hits } = countSoftOutline(patches, on, lab, width, height, gap);

  return patches.list.some(
    (patch, k) => k > 0 && patch.n > area * 0.003 && tries[k] >= 12 && hits[k] / tries[k] >= 0.5,
  );
}

function countSoftOutline(
  { id, list }: Blobs,
  on: Uint8Array,
  lab: Float32Array,
  width: number,
  height: number,
  gap: number,
) {
  const hits = list.map(() => 0);
  const tries = list.map(() => 0);

  for (let y = gap; y < height - gap; y++) {
    for (let x = gap; x < width - gap; x++) {
      const pixel = y * width + x;
      if (!on[pixel]) {
        continue;
      }

      for (const [dx, dy] of SIDES) {
        const outwards = dy * width + dx;
        if (on[pixel + outwards]) {
          continue;
        }

        const inside = pixel - outwards * (gap >> 1);
        const outside = pixel + outwards * gap;
        const patch = id[inside] || id[pixel];
        if (!patch || on[outside]) {
          continue;
        }

        tries[patch]++;

        const difference = Math.hypot(
          lab[inside * 3] - lab[outside * 3],
          lab[inside * 3 + 1] - lab[outside * 3 + 1],
          lab[inside * 3 + 2] - lab[outside * 3 + 2],
        );
        if (difference < 9) {
          hits[patch]++;
        }
      }
    }
  }

  return { tries, hits };
}

const LAST = MODEL_SIDE - 1;

function turnSquare<Pixels extends Uint8Array | Float32Array>(
  square: Pixels,
  channels: number,
  quarters: 1 | 2 | 3,
): Pixels {
  const turned = new (square.constructor as new (length: number) => Pixels)(square.length);

  for (let y = 0; y < MODEL_SIDE; y++) {
    for (let x = 0; x < MODEL_SIDE; x++) {
      let toX = y;
      let toY = LAST - x;

      if (quarters === 1) {
        toX = LAST - y;
        toY = x;
      } else if (quarters === 2) {
        toX = LAST - x;
        toY = LAST - y;
      }

      const from = (y * MODEL_SIDE + x) * channels;
      const to = (toY * MODEL_SIDE + toX) * channels;

      for (let channel = 0; channel < channels; channel++) {
        turned[to + channel] = square[from + channel];
      }
    }
  }

  return turned;
}

export const EMPTY = 'No clothes found';

export interface Photo {
  rgb: Buffer;
  width: number;
  height: number;
}

export interface Finding {
  share: number;
  confident: boolean;
  method: 'model' | 'plain';
  why?: string;
  paper?: Lab;
}

export interface FoundGarment extends Finding {
  garment: Float32Array;
  width: number;
  height: number;
}

interface SmallCopy {
  lab: Float32Array;
  width: number;
  height: number;
}

type Shape = Pick<FoundGarment, 'garment' | 'confident' | 'method' | 'why'>;

const SLOW = 6000;
const LEAST_SHARE = 0.02;

interface Options {
  isQuick?: boolean;
}

function rememberOnce<Value>(make: () => Value) {
  let made: { value: Value } | undefined;

  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

export async function findGarment(
  photo: Photo,
  infer: Infer | null,
  { isQuick = false }: Options = {},
): Promise<FoundGarment> {
  const small = await createSmallCopy(photo);
  const { lab, width, height } = small;
  const getPlain = rememberOnce(() => floodBackground(lab, width, height));
  let shape: Shape;

  if (infer) {
    const square = await getModelSquare(photo);
    shape = await lookWithModel(infer, { square, small, getPlain, isQuick });
  } else {
    const { garment, ok, why } = getPlain();
    shape = { garment, confident: ok, method: 'plain', why };
  }

  const { garment, method } = shape;
  const { main, paper: marked, hasOthers } = keepOneGarment(garment, lab, width, height);
  const share = fillPinholes(garment, width, height) / garment.length;

  const { confident, why } = judge(
    { ...shape, ...(hasOthers && { confident: false, why: 'Photograph one item only' }) },
    share,
    main ? countTouchedSides(main, width, height) : 4,
  );

  const paper = marked ?? (confident ? findStrayPaper(lab, garment, width, height) : undefined);

  if (isQuick) {
    keepLargestPiece(garment, width, height);
  }

  return {
    garment,
    width,
    height,
    share,
    confident,
    method,
    ...(why && { why }),
    ...(paper && { paper }),
  };
}

const getRawPhoto = ({ rgb, width, height }: Photo) =>
  sharp(rgb, { raw: { width, height, channels: 3 } });

async function createSmallCopy(photo: Photo): Promise<SmallCopy> {
  const scale = Math.min(1, MODEL_SIDE / Math.max(photo.width, photo.height));
  const width = Math.round(photo.width * scale);
  const height = Math.round(photo.height * scale);
  const rgb = await getRawPhoto(photo).resize(width, height, { fit: 'fill' }).raw().toBuffer();
  return { lab: toLab(rgb, width * height), width, height };
}

const getModelSquare = (photo: Photo) =>
  getRawPhoto(photo).resize(MODEL_SIDE, MODEL_SIDE, { fit: 'fill' }).raw().toBuffer();

const toSmallCopy = (square: Float32Array, { width, height }: SmallCopy) =>
  resample(square, MODEL_SIDE, MODEL_SIDE, width, height);

const onePhotoAtATime = pLimit(1);

interface Subject {
  square: Buffer;
  small: SmallCopy;
  getPlain: () => Flooded;
  isQuick: boolean;
}

async function lookWithModel(infer: Infer, subject: Subject): Promise<Shape> {
  const [look, ...turned] = await onePhotoAtATime(() => takeLooks(infer, subject));
  if (!turned.length) {
    return { garment: Float32Array.from(look), confident: true, method: 'model' };
  }

  return combineLooks([look, ...turned], subject);
}

async function takeLooks(
  infer: Infer,
  { square, small, getPlain, isQuick }: Subject,
): Promise<Look[]> {
  const { likelihood, ms } = await infer(square);
  const look = toSmallCopy(likelihood, small);
  const isEnough = isQuick ? !isTooSmall(look) : !looksOdd(look, small, getPlain());
  if (ms >= SLOW || isEnough) {
    return [look];
  }

  const upsideDown = await infer(turnSquare(square, 3, 2));
  const onItsSide = await infer(turnSquare(square, 3, 1));

  return [
    look,
    toSmallCopy(turnSquare(upsideDown.likelihood, 1, 2), small),
    toSmallCopy(turnSquare(onItsSide.likelihood, 1, 3), small),
  ];
}

const isTooSmall = (look: Look) => countOn(toMask(look)) < look.length * LEAST_SHARE;

function looksOdd(look: Look, { lab, width, height }: SmallCopy, plain: Flooded): boolean {
  const shape = toMask(look);
  const area = countOn(shape);

  if (isTooSmall(look)) {
    return true;
  }

  const atEdge = countAtEdge(shape, width, height);
  let doubtful = 0;

  for (const likelihood of look) {
    if (likelihood > 0.1 && likelihood < 0.9) {
      doubtful++;
    }
  }

  if (atEdge > (width + height) * 0.03 || doubtful > area * 0.035) {
    return true;
  }

  const [, ...pieces] = findBlobs(shape, width, height).list;

  return (
    pieces.filter(piece => piece.n > area * 0.04).length > 1 ||
    hasSheetInside(look, lab, width, height) ||
    (plain.ok && getOverlap(shape, toMask(plain.garment)) < 0.93)
  );
}

function combineLooks(looks: Look[], { small, getPlain }: Subject): Shape {
  const plain = getPlain();
  const { lab, width, height } = small;
  const shapes = looks.map(toMask);

  const pairs = [
    [0, 1],
    [0, 2],
    [1, 2],
  ]
    .map(([a, b]) => ({ a, b, alike: getOverlap(shapes[a], shapes[b]) }))
    .sort((one, other) => other.alike - one.alike);

  const [closest, second, third] = pairs;
  const isOneLost = Math.max(second.alike, third.alike) < 0.5;

  if (isOneLost && closest.alike < 0.6 && plain.ok) {
    return {
      garment: plain.garment,
      confident: false,
      method: 'plain',
      why: 'Use a plain background',
    };
  }

  const agreeing = isOneLost ? [looks[closest.a], looks[closest.b]] : looks;

  return {
    garment: mergeMasks(agreeing, lab, width, height),
    method: 'model',
    ...(closest.alike < 0.9
      ? { confident: false, why: 'Use a plain background' }
      : { confident: true }),
  };
}

function judge({ confident, why }: Shape, share: number, sides: number) {
  if (share < LEAST_SHARE || share > 0.95) {
    return { confident: false, why: EMPTY };
  }
  if (sides > 2) {
    return { confident: false, why: why ?? 'Step back to show all of it' };
  }

  return { confident, why };
}
