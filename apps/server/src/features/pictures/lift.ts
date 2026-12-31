import { type Lab, rgbToLab } from '@komoda/domain/clothes/lab.ts';
import { getKindName } from '@komoda/domain/clothes/names.ts';
import type { FlatLay, Item } from '@komoda/domain/types.ts';
import { getClothColourDifference, labToRgb } from '@komoda/garment-images/colour-space.ts';
import { readRgba } from '@komoda/garment-images/pixels.ts';
import { openImage } from '@komoda/images/open-image.ts';
import type { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { hasPictures, hasReader } from '../../ai/language.ts';
import { hasUsesLeft } from '../../ai/person-uses.ts';
import { type Book, createPicture, getProductModel } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { addSoftShadow } from '../../image-processor.ts';
import type { Check, Verdict } from './check.ts';
import { getBackgroundColour } from './ground.ts';
import {
  buildJudgePrompt,
  buildLiftPrompt,
  buildPartsPrompt,
  Judgement,
  type LiftedItem,
  PartsAnswer,
  type Source,
} from './lift.prompt.ts';
import { toPlainText } from './plain-text.ts';
import { createTile } from './tile.ts';

const FEWEST_PATCHES = 6;

async function getCloth(picture: Buffer): Promise<Lab | null> {
  const { data, width, height } = await readRgba(openImage(picture).toColourspace('srgb'));
  const reach = Math.round(width * 0.015);
  const patches: Lab[] = [];

  for (let y = reach; y < height - reach; y += reach * 3) {
    for (let x = reach; x < width - reach; x += reach * 3) {
      const colour = getPatchColour(data, width, x, y, reach);
      if (colour) {
        patches.push(colour);
      }
    }
  }

  if (patches.length < FEWEST_PATCHES) {
    return null;
  }

  const getMiddle = (channel: number) => {
    const values = patches.map(patch => patch[channel]).sort((a, b) => a - b);
    return values[values.length >> 1];
  };

  return [getMiddle(0), getMiddle(1), getMiddle(2)];
}

function getPatchColour(
  rgba: Buffer,
  width: number,
  x: number,
  y: number,
  reach: number,
): Lab | null {
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;

  for (let dy = -reach; dy <= reach; dy += 2) {
    for (let dx = -reach; dx <= reach; dx += 2) {
      const i = ((y + dy) * width + x + dx) * 4;
      if (rgba[i + 3] < 200) {
        return null;
      }

      red += rgba[i];
      green += rgba[i + 1];
      blue += rgba[i + 2];
      count++;
    }
  }

  return rgbToLab(Math.round(red / count), Math.round(green / count), Math.round(blue / count));
}

async function shiftColour(picture: Buffer, [byL, byA, byB]: Lab): Promise<Buffer> {
  const { data, width, height } = await readRgba(openImage(picture));

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) {
      const [L, a, b] = rgbToLab(data[i], data[i + 1], data[i + 2]);
      const moved = labToRgb([Math.max(0, Math.min(100, L + byL)), a + byA, b + byB]);
      data[i] = moved[0];
      data[i + 1] = moved[1];
      data[i + 2] = moved[2];
    }
  }

  return openImage(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

type Judged = z.infer<typeof Judgement>;

const SAME_GARMENT = 0.4;
const GOOD = 0.6;
const MOST_TRIES = 2;
const MOST_PICTURES = 4;

interface LiftOptions {
  book: Book;
  key: string;
  source?: Source;
  tint?: Lab | null;
  tell?: (step: string) => void;
}

interface Subject {
  item: LiftedItem;
  name: string;
  pictures: Buffer[];
  parts: string[];
  source?: Source;
  canJudge: boolean;
}

interface Finding {
  check: Check;
  most: number;
}

interface Try {
  image: Buffer;
  verdict: Verdict;
  wrong?: string[];
}

export async function liftGarment(
  context: AppContext,
  item: LiftedItem,
  shots: Buffer[],
  { book, key, source, tint, tell }: LiftOptions,
): Promise<FlatLay['candidates'][number] | null> {
  if (!hasPictures(context) || !shots.length) {
    return null;
  }

  const model = getProductModel();
  const pictures = await Promise.all(
    shots.slice(0, MOST_PICTURES).map((shot, i) => toJpeg(shot, i ? 1024 : 1536)),
  );
  const name = toPlainText(item.name ?? getKindName(item as Item), 60);
  const canJudge = hasReader(context);
  const parts = canJudge ? await listParts(context, name, pictures, source) : [];
  const subject: Subject = { item, name, pictures, parts, source, canJudge };
  let best: Try | null = null;
  let wrong: string[] = [];

  for (let round = 0; round < MOST_TRIES; round++) {
    if (best && !hasUsesLeft(context.store, 'pictures')) {
      break;
    }

    tell?.(round ? 'Making the product picture again' : 'Making the product picture');

    const drawn = await createPicture(
      context,
      model,
      {
        what: 'flatlay',
        prompt: buildLiftPrompt(item, { source, views: pictures.length - 1, parts, wrong }),
        images: pictures,
        ratio: 5 / 6,
      },
      book,
      `${key}:${round}:`,
    );

    const made = await checkTry(
      context,
      subject,
      await createTile(await context.media.read(drawn)),
      tint,
    );

    wrong = made.wrong ?? wrong;
    const { score, checks } = made.verdict;
    const failed = checks.filter(check => !check.ok).map(check => check.name);
    context.log.info({ model: model.id, score, failed }, 'extracted garment checked');

    if (!best || score > best.verdict.score) {
      best = made;
    }
    if (score >= GOOD) {
      break;
    }
  }

  if (!best || best.verdict.score < SAME_GARMENT) {
    return null;
  }

  const { id } = await context.media.save(await addSoftShadow(best.image), 'flat');
  return { media: id, model: model.id, score: best.verdict.score, checks: best.verdict.checks };
}

const toJpeg = (picture: Buffer, longest: number) =>
  openImage(picture)
    .rotate()
    .resize({ width: longest, height: longest, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .jpeg({ quality: 93 })
    .toBuffer();

async function listParts(
  context: AppContext,
  name: string,
  pictures: Buffer[],
  source?: Source,
): Promise<string[]> {
  try {
    const { parts } = await askAI(context, {
      what: 'judge',
      job: 'look',
      images: pictures,
      schema: PartsAnswer,
      text: buildPartsPrompt(name, source),
    });

    return parts.map(part => part.replace(/[^\p{L}\p{N} .,'"()°%/-]/gu, '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

async function checkTry(
  context: AppContext,
  subject: Subject,
  drawn: Buffer,
  tint: Lab | null | undefined,
): Promise<Try> {
  const { image, finding } = await matchTint(drawn, tint);
  const judged = subject.canJudge ? await judge(context, subject, image) : null;
  const findings = [...(finding ? [finding] : []), ...(judged ? getJudgedFindings(judged) : [])];
  let score = 1;

  for (const { check, most } of findings) {
    if (!check.ok) {
      score = Math.min(score, most);
    }
  }

  const verdict = { score, checks: findings.map(({ check }) => check) };
  return { image, verdict, wrong: judged ? getMistakesIn(judged) : undefined };
}

const MOST_CAST = 12;
const LEAST_CAST = 2;

async function matchTint(
  image: Buffer,
  tint: Lab | null | undefined,
): Promise<{ image: Buffer; finding?: Finding }> {
  const cloth = tint && (await getCloth(image));
  if (!tint || !cloth) {
    return { image };
  }

  const distance = getClothColourDifference(tint, cloth);

  if (distance > MOST_CAST) {
    const note = 'The colour differs from the shop’s.';
    return { image, finding: { check: { name: 'Colour', ok: false, note }, most: 0.3 } };
  }

  if (distance <= LEAST_CAST) {
    return { image, finding: { check: { name: 'Colour', ok: true }, most: 0.3 } };
  }

  const step: Lab = [tint[0] - cloth[0], tint[1] - cloth[1], tint[2] - cloth[2]];
  const note = 'Colour corrected to match the shop.';

  return {
    image: await shiftColour(image, step),
    finding: { check: { name: 'Colour', ok: true, note }, most: 0.3 },
  };
}

async function judge(
  context: AppContext,
  { item, name, pictures, parts, source }: Subject,
  image: Buffer,
): Promise<Judged | null> {
  try {
    const onPlainGround = await openImage(image)
      .flatten({ background: getBackgroundColour(item.hex ?? '#808080') })
      .jpeg({ quality: 92 })
      .toBuffer();

    return await askAI(context, {
      what: 'judge',
      images: [...pictures, onPlainGround],
      schema: Judgement,
      text: buildJudgePrompt(name, pictures.length, parts, source),
    });
  } catch {
    return null;
  }
}

function getJudgedFindings(judged: Judged): Finding[] {
  const { overall } = judged;
  const differing = judged.parts.filter(part => !part.same);

  return [
    { check: getGarmentOnly(judged), most: 0.2 },
    {
      check: {
        name: 'Details',
        ok: !differing.length && overall === 'same',
        note: getSecondLookNote(judged, differing),
      },
      most: getMostFor(overall, differing.length),
    },
  ];
}

function getMostFor(overall: Judged['overall'], differing: number) {
  if (overall !== 'different') {
    return 0.65;
  }

  return differing > 2 ? 0.3 : 0.5;
}

function getGarmentOnly({ person, others }: Judged): Check {
  const name = 'Only the item';

  if (person) {
    return { name, ok: false, note: 'Part of the person is still visible.' };
  }

  return others
    ? { name, ok: false, note: 'Other clothes are still visible.' }
    : { name, ok: true };
}

function getSecondLookNote({ overall }: Judged, differing: Judged['parts']) {
  if (differing.length) {
    return differing
      .slice(0, 3)
      .map(({ part, note }) => (note ? `${part}: ${note}` : `The ${part.toLowerCase()} differs`))
      .map(sentence => sentence.replace(/[.\s]*$/, '.'))
      .join(' ');
  }

  return overall === 'same' ? 'Every part matches.' : 'Something small is different.';
}

function getMistakesIn({ person, others, parts }: Judged): string[] {
  return [
    ...(person ? ['a part of the person was still visible'] : []),
    ...(others ? ['other clothes were still visible'] : []),
    ...parts
      .filter(part => !part.same)
      .map(({ part, note }) => `${part}: ${note ?? 'was different'}`),
  ].slice(0, 6);
}
