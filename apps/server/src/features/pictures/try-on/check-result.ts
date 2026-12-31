import { type Lab } from '@komoda/domain/clothes/lab.ts';
import type { BodyPhoto } from '@komoda/domain/types.ts';
import { getClothColourDifference } from '@komoda/garment-images/colour-space.ts';
import { openImage } from '@komoda/images/open-image.ts';
import type { Check } from '../check.ts';
import {
  findPerson,
  getColourAt,
  getSmallPicture,
  type Person,
  type SmallPicture,
} from './small-picture.ts';

interface Head {
  centre: number;
  top: number;
  width: number;
  height: number;
}

const SAME_FACE = 0.82;
const OTHER_FACE = 0.55;
const OTHER_SKIN = 4.5;

function checkFace(
  before: SmallPicture,
  after: SmallPicture,
  person: Person | null,
  hasHat: boolean,
): Check {
  const head = findHead(before, person);
  const underHat = hasHat ? Math.round(head.height * 0.4) : 0;

  const alike = getLikeness(before, after, {
    left: Math.round(head.centre - head.width / 2),
    top: head.top + underHat,
    width: head.width,
    height: head.height - underHat,
  });

  const skinBefore = getSkinTone(before, head);
  const skinAfter = getSkinTone(after, head);
  const hasOtherSkin = getClothColourDifference(skinBefore, skinAfter) > OTHER_SKIN;
  if (alike >= SAME_FACE && !hasOtherSkin) {
    return { name: 'Face', ok: true };
  }

  if (alike < OTHER_FACE) {
    const note = 'The face no longer looks like yours. Look only at the clothes.';
    return { name: 'Face', ok: false, note };
  }

  const note = hasOtherSkin
    ? `Your skin came out ${describeTone(skinAfter[0] - skinBefore[0])}.`
    : 'The face changed a little.';

  return { name: 'Face', ok: false, note };
}

function describeTone(lighter: number) {
  if (Math.abs(lighter) < 3) {
    return 'in another tone';
  }

  return lighter > 0 ? 'lighter' : 'darker';
}

function findHead({ width, height }: SmallPicture, person: Person | null): Head {
  const top = person?.box.y ?? Math.round(height * 0.06);
  const bodyHeight = person?.box.h ?? Math.round(height * 0.86);
  const headHeight = Math.round(bodyHeight * 0.135);
  let sum = 0;
  let count = 0;

  for (let y = top; person && y < top + headHeight; y++) {
    for (let x = 0; x < width; x++) {
      if (person.mask[y * width + x]) {
        sum += x;
        count++;
      }
    }
  }

  return {
    centre: count ? sum / count : width / 2,
    top,
    width: Math.round(headHeight * 0.72),
    height: headHeight,
  };
}

function getSkinTone(picture: SmallPicture, { centre, top, width, height }: Head): Lab {
  const sums = [0, 0, 0];
  let count = 0;

  for (let y = top + Math.round(height * 0.45); y < top + height * 0.85; y++) {
    for (let x = Math.round(centre - width * 0.25); x < centre + width * 0.25; x++) {
      getColourAt(picture, x, y).forEach((value, channel) => {
        sums[channel] += value;
      });

      count++;
    }
  }

  return sums.map(sum => sum / (count || 1)) as Lab;
}

interface Patch {
  left: number;
  top: number;
  width: number;
  height: number;
}

const SLACK = 3;

function getLikeness(before: SmallPicture, after: SmallPicture, patch: Patch) {
  let best = -1;

  for (let moveY = -SLACK; moveY <= SLACK; moveY++) {
    for (let moveX = -SLACK; moveX <= SLACK; moveX++) {
      const alike = getCorrelation(before, after, patch, moveX, moveY);
      if (alike > best) {
        best = alike;
      }
    }
  }

  return best;
}

function getCorrelation(
  before: SmallPicture,
  after: SmallPicture,
  { left, top, width, height }: Patch,
  moveX: number,
  moveY: number,
) {
  let count = 0;
  let sumBefore = 0;
  let sumAfter = 0;
  let squaresBefore = 0;
  let squaresAfter = 0;
  let products = 0;

  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      if (!isIn(before, x, y) || !isIn(after, x + moveX, y + moveY)) {
        continue;
      }

      const one = getGreyAt(before, x, y);
      const other = getGreyAt(after, x + moveX, y + moveY);
      count++;
      sumBefore += one;
      sumAfter += other;
      squaresBefore += one * one;
      squaresAfter += other * other;
      products += one * other;
    }
  }

  if (count < width * height * 0.6) {
    return -1;
  }

  const shared = products - (sumBefore * sumAfter) / count;
  const spreadBefore = squaresBefore - (sumBefore * sumBefore) / count;
  const spreadAfter = squaresAfter - (sumAfter * sumAfter) / count;
  return shared / Math.sqrt(spreadBefore * spreadAfter || 1);
}

const isIn = ({ width, height }: SmallPicture, x: number, y: number) =>
  x >= 0 && y >= 0 && x < width && y < height;

function getGreyAt({ data, width }: SmallPicture, x: number, y: number) {
  const i = (y * width + x) * 4;
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
}

interface DriftOptions {
  hat?: boolean;
  kind?: BodyPhoto['kind'];
}

const HEIGHT = 480;

export async function getDrift(
  photo: Buffer,
  result: Buffer,
  { hat, kind }: DriftOptions = {},
): Promise<Check[]> {
  const before = await getSmallPicture(photo, HEIGHT);
  const after = await toSameSize(result, before);
  const personBefore = findPerson(before);
  const personAfter = findPerson(after);

  return [
    kind !== 'back' && checkFace(before, after, personBefore, !!hat),
    checkBackground(before, after, personBefore, personAfter),
    personBefore && personAfter && checkBody(before.height, personBefore, personAfter),
  ].filter(check => !!check);
}

async function toSameSize(result: Buffer, { width, height }: SmallPicture): Promise<SmallPicture> {
  const meta = await openImage(result).metadata();
  const difference = Math.log(meta.width! / meta.height! / (width / height));
  if (Math.abs(difference) < 0.1) {
    return getSmallPicture(result, height, width);
  }

  const data = await openImage(result)
    .resize({ width, height, fit: 'cover' })
    .ensureAlpha()
    .raw()
    .toBuffer();

  return { data, width, height };
}

const NEIGHBOURS = [
  [0, 0],
  [-2, 0],
  [2, 0],
  [0, -2],
  [0, 2],
];

const FEWEST_PLACES = 60;

function checkBackground(
  before: SmallPicture,
  after: SmallPicture,
  personBefore: Person | null,
  personAfter: Person | null,
): Check | null {
  const { width, height } = before;
  const margin = Math.round(height * 0.035);

  const isClearOf = (person: Person | null, x: number, y: number) =>
    !person ||
    x < person.box.x - margin ||
    x > person.box.x + person.box.w + margin ||
    y < person.box.y - margin;

  const isBackground = (x: number, y: number) =>
    personBefore
      ? isClearOf(personBefore, x, y) && isClearOf(personAfter, x, y)
      : x <= width * 0.14 || x >= width * 0.86;

  let places = 0;
  let changed = 0;

  for (let y = 2; y < height - 2; y += 3) {
    for (let x = 2; x < width - 2; x += 3) {
      if (isBackground(x, y)) {
        places++;

        if (getNearestColour(before, after, x, y) > 7) {
          changed++;
        }
      }
    }
  }

  if (places <= FEWEST_PLACES) {
    return null;
  }

  const share = changed / places;
  if (share < 0.12) {
    return { name: 'Background', ok: true };
  }

  const note =
    share > 0.5 ? 'The room and light were replaced.' : 'Part of the background changed.';

  return { name: 'Background', ok: false, note };
}

function getNearestColour(before: SmallPicture, after: SmallPicture, x: number, y: number) {
  const { width, height } = before;
  const colour = getColourAt(before, x, y);
  let nearest = 99;

  for (const [moveX, moveY] of NEIGHBOURS) {
    const toX = Math.max(0, Math.min(width - 1, x + moveX));
    const toY = Math.max(0, Math.min(height - 1, y + moveY));
    nearest = Math.min(nearest, getClothColourDifference(colour, getColourAt(after, toX, toY)));
  }

  return nearest;
}

function checkBody(pictureHeight: number, { box: before }: Person, { box: after }: Person): Check {
  const growth = Math.log(after.h / before.h);
  const feetMoved = Math.abs(after.y + after.h - before.y - before.h) / pictureHeight;

  if (Math.abs(growth) >= 0.05) {
    const note = `You look ${growth > 0 ? 'taller' : 'shorter'} than in your photo.`;
    return { name: 'Body', ok: false, note };
  }

  if (feetMoved >= 0.04) {
    const note = 'You are standing in a different place than in your photo.';
    return { name: 'Body', ok: false, note };
  }

  return { name: 'Body', ok: true };
}
