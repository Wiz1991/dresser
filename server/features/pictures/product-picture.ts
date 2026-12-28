// Draws a clean product picture from a photo of the garment, puts its colour right and keeps only what is still the same garment.

import { z } from 'zod';
import type { CheckedVersion, FlatLay, Item } from '../../../domain/types.ts';
import { askAI } from '../../ai/ask.ts';
import { hasAI } from '../../ai/language.ts';
import { type Book, createPicture, Gone, type Model } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { Retry } from '../../jobs/jobs.ts';
import { isStorageUnavailable } from '../../storage/storage.ts';
import { type Check, type Verdict } from './check.ts';
import { matchClothColour } from './cloth-colour.ts';
import { addBackground } from './ground.ts';
import { buildProductPicturePrompt, type References } from './product-picture.prompt.ts';
import { addSoftShadow } from './soft-shadow.ts';
import { createTile } from './tile.ts';

// Is the made picture still the same garment? A model that sees both decides. When none can look, the picture is only offered.

const Comparison = z.object({
  differences: z
    .array(z.object({ what: z.string().max(140), weight: z.enum(['small', 'big']) }))
    .max(20),
  overall: z.enum(['same', 'close', 'different']),
});
type Comparison = z.infer<typeof Comparison>;

const SCORE = { same: 1, close: 0.8, different: 0.3 };
const WITH_A_BIG_DIFFERENCE = 0.5;
const NOT_COMPARED = 0.5;

const QUESTION = `Picture 1 is a real garment, cut out of a photo taken at home. Hard shadows, the colour of a lamp, creases, a hanger and leftover pieces of the background belong to the photo, not to the garment. Picture 2 is computer-made and should show the very same garment, laid out neatly.
Compare part by part: pattern, print, logo, every visible word, number of buttons, pockets, collar, closure, cuffs, hem, trims, cloth, cut and proportions, colour. How it is laid out, creases and light may differ, and so may what picture 1 does not show.
Name only real differences of the garment, one each, in at most 12 plain words, with their weight. overall: "same" if its owner would notice nothing, "close" for one or two small differences, "different" otherwise.`;

interface Judgement extends Verdict {
  /** What a next version should do better. Empty when nobody could look. */
  mistakes: string[];
}

function noteFor(overall: Comparison['overall'], mistakes: string[]) {
  if (mistakes.length) {
    return `${mistakes.slice(0, 3).join('. ')}.`;
  }
  return overall === 'same' ? 'Every part matches.' : 'It does not look like the same garment.';
}

function judgementFrom({ differences, overall }: Comparison): Judgement {
  const hasBigDifference = differences.some(difference => difference.weight === 'big');
  const score = hasBigDifference ? Math.min(SCORE[overall], WITH_A_BIG_DIFFERENCE) : SCORE[overall];
  const mistakes = differences.map(difference => difference.what.replace(/[.\s]+$/, ''));
  const check: Check = {
    name: 'Same garment',
    ok: overall === 'same' && !mistakes.length,
    note: noteFor(overall, mistakes),
  };
  return { score, checks: [check], mistakes };
}

async function judgeSameGarment(
  context: AppContext,
  real: Buffer,
  made: Buffer,
): Promise<Judgement> {
  if (hasAI()) {
    try {
      const comparison = await askAI(context, {
        what: 'judge',
        images: [real, made],
        schema: Comparison,
        text: QUESTION,
      });
      return judgementFrom(comparison);
    } catch (error) {
      context.log.warn({ err: String((error as Error)?.message) }, 'no second look at a picture');
    }
  }
  const note = 'Could not be compared with your photo. Look closely.';
  return {
    score: NOT_COMPARED,
    checks: [{ name: 'Same garment', ok: false, note }],
    mistakes: [],
  };
}

type Candidate = FlatLay['candidates'][number];

/** Below this it is a different garment and is not offered. */
const SAME_ENOUGH = 0.4;
/** From here on another try is not worth its price. */
export const GOOD = 0.8;

interface ProductPictureOrder {
  item: Item;
  /** The garment cut out of its photo. */
  real: Buffer;
  closeup?: Buffer | null;
  back?: Buffer | null;
  model: Model;
  book: Book;
  tell: (step: string) => void;
}

async function checkVersion(
  context: AppContext,
  { real, model }: ProductPictureOrder,
  made: Buffer,
): Promise<CheckedVersion> {
  const cut = await createTile(made);
  const matched = await matchClothColour(real, cut);
  const image = matched?.image ?? cut;
  const { score, checks, mistakes } = await judgeSameGarment(context, real, image);
  context.log.info(
    {
      model: model.id,
      score,
      colourMoved: matched && +matched.moved.toFixed(1),
      mistakes: mistakes.length,
    },
    'product picture checked',
  );
  const isSame = score >= SAME_ENOUGH;
  const save = async () => context.media.save(await addSoftShadow(image), 'flat');
  return {
    media: isSame ? (await save()).id : '',
    model: model.id,
    score,
    checks: matched
      ? [...checks, { name: 'Colour', ok: true, note: 'Brought back to the colour in your photo.' }]
      : checks,
    mistakes,
  };
}

interface Round {
  key: string;
  mistakes?: string[];
}

async function orderRound(
  context: AppContext,
  order: ProductPictureOrder,
  round: Round,
): Promise<void> {
  const { item, closeup, back, model, book } = order;
  const images = [await addBackground(order.real, item.hex)];
  const references: References = { mistakes: round.mistakes };
  if (closeup) {
    references.closeup = images.push(closeup);
  }
  if (back) {
    references.back = images.push(back);
  }
  await createPicture(
    context,
    model,
    {
      what: 'flatlay',
      prompt: buildProductPicturePrompt(item, references),
      images,
      ratio: 5 / 6,
    },
    book,
    round.key,
  );
}

/** Checks a picture, or takes what an earlier run of this job found: looking costs money too. */
async function checkOnce(
  context: AppContext,
  order: ProductPictureOrder,
  key: string,
  id: string,
): Promise<CheckedVersion | null> {
  const getCall = () => order.book.calls().find(call => call.key === key && call.state === 'done');
  const known = getCall()?.checked?.[id];
  if (known !== undefined) {
    return known;
  }
  let version: CheckedVersion | null = null;
  try {
    version = await checkVersion(context, order, await context.media.read(id));
  } catch (error) {
    if (error instanceof Retry || isStorageUnavailable(error)) {
      throw error;
    }
    context.log.warn({ err: String((error as Error)?.message) }, 'a picture was not checked');
  }
  context.store.change(() => {
    const call = getCall();
    if (call) {
      order.book.save({ ...call, checked: { ...call.checked, [id]: version } });
    }
  });
  return version;
}

async function drawRound(
  context: AppContext,
  order: ProductPictureOrder,
  round: Round,
): Promise<CheckedVersion[]> {
  const { book, tell } = order;
  const done = () =>
    book.calls().filter(call => call.state === 'done' && call.key.startsWith(round.key));
  if (!done().some(call => call.closed)) {
    await orderRound(context, order, round);
    context.store.change(() => {
      for (const call of done()) {
        book.save({ ...call, closed: true });
      }
    });
  }
  tell('Comparing with your photo');
  const versions: CheckedVersion[] = [];
  for (const call of done()) {
    for (const id of call.media ?? []) {
      const version = await checkOnce(context, order, call.key, id);
      if (version) {
        versions.push(version);
      }
    }
  }
  return versions;
}

/** One more, told what was wrong. When it is refused or there is no money left, the first ones still count. */
async function drawBetterOne(context: AppContext, order: ProductPictureOrder, mistakes: string[]) {
  order.tell('Making a better one');
  try {
    return await drawRound(context, order, { key: 'again', mistakes });
  } catch (error) {
    const isOver = (error as { final?: boolean })?.final && !(error instanceof Gone);
    if (!isOver) {
      throw error; // the queue tries again, or the person threw it away
    }
    context.log.warn({ err: String((error as Error).message) }, 'no better picture');
    return [];
  }
}

const bestFirst = (versions: CheckedVersion[]) => [...versions].sort((a, b) => b.score - a.score);

/** The versions worth offering, best first. When there is none, `problem` says what was wrong with them. */
export async function drawProductPicture(
  context: AppContext,
  order: ProductPictureOrder,
): Promise<{ candidates: Candidate[]; problem?: string }> {
  order.tell('Making the product picture');
  let versions = await drawRound(context, order, { key: 'flat' });
  const best = bestFirst(versions)[0];
  // without a named mistake the next one would be no better, and it costs as much
  if (best && best.score < GOOD && best.mistakes.length) {
    versions = [...versions, ...(await drawBetterOne(context, order, best.mistakes.slice(0, 5)))];
  }
  const candidates = bestFirst(versions)
    .filter(version => version.media)
    .map(({ mistakes: _mistakes, ...candidate }) => candidate);
  if (candidates.length) {
    return { candidates };
  }
  const notes = versions.flatMap(version => version.checks.filter(check => !check.ok));
  const problem = [...new Set(notes.flatMap(check => check.note ?? []))].slice(0, 2).join(' ');
  return { candidates, problem };
}
