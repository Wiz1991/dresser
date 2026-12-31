import { rgbToLab } from '@komoda/domain/clothes/lab.ts';
import type { GarmentType } from '@komoda/domain/types.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import {
  analysePicture,
  getMedianColour,
  type Lab,
  type PictureAnalysis,
} from './analyse-picture.ts';

export interface About {
  name?: string;
  type?: GarmentType;
  colour?: string;
}

export interface Part {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

export interface Choice {
  main: number;
  worn: boolean;
  part?: Part;
  others: number[];
  cloth: Point[];
}

const aloneIn = (main: number): Choice => ({ main, worn: false, others: [], cloth: [] });

const thousandths = z.number().min(0).max(1000);

const SortedPictures = z.object({
  pictures: z
    .array(
      z.object({
        n: z.number().int(),
        shows: z.enum(['alone', 'worn', 'detail', 'other']),
        side: z.enum(['front', 'back', 'side']).nullable(),
        whole: z.boolean(),
        same_colour: z.boolean(),
        garment: z
          .object({ left: thousandths, top: thousandths, right: thousandths, bottom: thousandths })
          .nullable(),
      }),
    )
    .max(16),
  cloth: z
    .object({
      n: z.number().int(),
      points: z.array(z.object({ x: thousandths, y: thousandths })).max(5),
    })
    .nullable(),
});

const INSTRUCTIONS = `You sort the pictures of one garment from a shop page.
For each picture:
- shows: "alone" when it shows this garment and nothing else of clothing: laid flat, on a hanger, or as if worn by nobody. "worn" when a person, a part of a person or a shop dummy wears it. "detail" for a close-up of it. "other" for anything else, such as several colours side by side, a size table or another product.
- side: the side of the garment that faces the camera.
- whole: the garment is in the picture from top to bottom and not cut off.
- same_colour: it is the colour named in the question, or the one in picture 1 when none is named.
- garment: the box around this garment alone, without the head, hands, legs and other clothes, in thousandths of the width and height of the picture.
cloth: up to five places on the garment in the best front picture where only its main cloth is seen, in ordinary light, away from folds, seams, prints and shadows, in thousandths. n is that picture.`;

export async function findAlone(pictures: Buffer[], about: About, sure = 1): Promise<number> {
  return getFirstAlone(await lookAtAll(pictures, about), sure);
}

const lookAtAll = (pictures: Buffer[], about: About) =>
  Promise.all(pictures.map(picture => lookOrNothing(picture, about.type)));

const sharesColour = (looks: PictureAnalysis[], sure: number) => (i: number) => {
  const { tint } = looks[i];
  return i < sure || !tint || looks[0].near(tint) > 0.12;
};

const getFirstAlone = (looks: PictureAnalysis[], sure: number) => {
  const isThisColour = sharesColour(looks, sure);
  return looks.findIndex((shown, i) => shown.alone && isThisColour(i));
};

export async function choosePicture(
  context: AppContext,
  pictures: Buffer[],
  about: About,
  sure = 1,
  free = false,
): Promise<Choice> {
  const looks = await lookAtAll(pictures, about);
  const alone = getFirstAlone(looks, sure);
  if (alone >= 0) {
    return aloneIn(alone);
  }

  const guess = getLeastSkin(looks, sure);

  if (free || !hasAI(context)) {
    return guess;
  }

  try {
    return getChoiceFrom(await sortByModel(context, pictures, about), pictures.length) ?? guess;
  } catch (error) {
    context.log.info(
      { err: String((error as Error)?.message ?? error).slice(0, 120) },
      'shop pictures were not sorted',
    );

    return guess;
  }
}

const lookOrNothing = (picture: Buffer, type?: GarmentType) =>
  analysePicture(picture, type).catch(
    (): PictureAnalysis => ({ alone: false, skin: 0, near: () => 0, why: 'unreadable' }),
  );

function getLeastSkin(looks: PictureAnalysis[], sure: number): Choice {
  const isThisColour = sharesColour(looks, sure);

  const [least] = looks
    .slice(0, sure)
    .map((shown, i) => ({ i, cost: shown.skin * 4 + i * 0.04 }))
    .sort((a, b) => a.cost - b.cost);

  const main = least?.i ?? 0;
  const showsSkin = (i: number) => looks[i].skin > 0.02;
  if (!showsSkin(main)) {
    return aloneIn(main);
  }

  const others = [...looks.keys()]
    .filter(i => i !== main && isThisColour(i) && showsSkin(i) && looks[i].why !== 'colours')
    .slice(0, 3);

  return { main, worn: true, others, cloth: [] };
}

type Sorted = z.infer<typeof SortedPictures>;
type SortedPicture = Sorted['pictures'][number];

async function sortByModel(context: AppContext, pictures: Buffer[], about: About): Promise<Sorted> {
  const images = await Promise.all(
    pictures.map(picture =>
      openImage(picture)
        .rotate()
        .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#fff' })
        .jpeg({ quality: 84 })
        .toBuffer(),
    ),
  );

  const garment = [about.name, about.colour && `colour: ${about.colour}`]
    .filter(Boolean)
    .join(', ');

  return askAI(context, {
    what: 'gallery',
    system: INSTRUCTIONS,
    images,
    schema: SortedPictures,
    text: `${pictures.length} pictures, numbered from 1 in this order. ${quoteUntrustedText('garment', garment || 'the garment in picture 1')}`,
  });
}

function getChoiceFrom({ pictures, cloth }: Sorted, count: number): Choice | null {
  const ofGarment = pictures.filter(
    ({ n, same_colour, shows }) => n >= 1 && n <= count && same_colour && shows !== 'other',
  );
  const isWholeFront = ({ side, whole }: SortedPicture) => side !== 'back' && whole;
  const alone = ofGarment.filter(picture => picture.shows === 'alone' && isWholeFront(picture));
  const bestAlone = alone.find(picture => picture.side === 'front') ?? alone[0];
  if (bestAlone) {
    return aloneIn(bestAlone.n - 1);
  }

  const worn = ofGarment.filter(picture => picture.shows === 'worn');
  const isFront = ({ side }: SortedPicture) => +(side === 'front');
  const [bestFront] = worn
    .filter(isWholeFront)
    .sort((a, b) => isFront(b) - isFront(a) || getGarmentArea(b) - getGarmentArea(a));
  const best = bestFront ?? worn[0];
  if (!best) {
    return null;
  }

  const part = getPart(best);
  const back = ofGarment.find(
    ({ n, side, shows }) => n !== best.n && side === 'back' && shows !== 'detail',
  );
  const otherView = worn.find(({ n, side }) => n !== best.n && n !== back?.n && side !== 'back');
  const closeUp = ofGarment.find(({ shows }) => shows === 'detail');

  return {
    main: best.n - 1,
    worn: true,
    ...(part && { part }),
    others: [otherView, back, closeUp].filter(picture => !!picture).map(({ n }) => n - 1),
    cloth:
      cloth?.n === best.n ? cloth.points.map(({ x, y }) => ({ x: x / 1000, y: y / 1000 })) : [],
  };
}

const getGarmentArea = ({ garment }: SortedPicture) =>
  garment ? (garment.right - garment.left) * (garment.bottom - garment.top) : 0;

function getPart({ garment }: SortedPicture): Part | undefined {
  if (!garment) {
    return undefined;
  }

  const width = garment.right - garment.left;
  const height = garment.bottom - garment.top;
  if (width <= 60 || height <= 60) {
    return undefined;
  }

  return { x: garment.left / 1000, y: garment.top / 1000, w: width / 1000, h: height / 1000 };
}

export async function cropToGarment(picture: Buffer, part: Part, room = 0.05): Promise<Buffer> {
  const turned = await openImage(picture).rotate().toBuffer();
  const { width, height } = await openImage(turned).metadata();
  const left = Math.max(0, Math.round((part.x - part.w * room) * width));
  const top = Math.max(0, Math.round((part.y - part.h * room) * height));

  return openImage(turned)
    .extract({
      left,
      top,
      width: Math.min(width - left, Math.round(part.w * (1 + 2 * room) * width)),
      height: Math.min(height - top, Math.round(part.h * (1 + 2 * room) * height)),
    })
    .toBuffer();
}

export async function measureClothColour(picture: Buffer, points: Point[]): Promise<Lab | null> {
  if (points.length < 2) {
    return null;
  }

  const { data, info } = await openImage(picture)
    .rotate()
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const patches = points
    .map(point => getPatchColour(data, info.width, info.height, point))
    .filter(colour => colour !== null);

  return patches.length ? getMedianColour(patches) : null;
}

function getPatchColour(rgb: Buffer, width: number, height: number, point: Point): Lab | null {
  const reach = Math.max(3, Math.round(width * 0.012));
  const centreX = Math.round(point.x * width);
  const centreY = Math.round(point.y * height);
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;

  for (let y = Math.max(0, centreY - reach); y <= Math.min(height - 1, centreY + reach); y++) {
    for (let x = Math.max(0, centreX - reach); x <= Math.min(width - 1, centreX + reach); x++) {
      const i = (y * width + x) * 3;
      red += rgb[i];
      green += rgb[i + 1];
      blue += rgb[i + 2];
      count++;
    }
  }

  return count
    ? rgbToLab(Math.round(red / count), Math.round(green / count), Math.round(blue / count))
    : null;
}
