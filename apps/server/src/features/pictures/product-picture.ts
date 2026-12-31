import type { CheckedVersion, FlatLay, Item } from '@komoda/domain/types.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { hasReader } from '../../ai/language.ts';
import { type Book, createPicture, Gone, type Model } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { addSoftShadow, matchClothColour } from '../../image-processor.ts';
import { Retry } from '../../jobs/jobs.ts';
import { isStorageUnavailable } from '../../storage/storage.ts';
import { type Check, type Verdict } from './check.ts';
import { addBackground } from './ground.ts';
import { buildProductPicturePrompt, type References } from './product-picture.prompt.ts';
import { createTile } from './tile.ts';

const Comparison = z.object({
  seen: z
    .array(z.object({ detail: z.string().max(160), made: z.string().max(200), same: z.boolean() }))
    .max(50),
  differences: z
    .array(z.object({ what: z.string().max(140), weight: z.enum(['small', 'big']) }))
    .max(30),
  overall: z.enum(['same', 'close', 'different']),
});

type Comparison = z.infer<typeof Comparison>;

const SCORE = { same: 1, close: 0.8, different: 0.3 };
const WITH_A_BIG_DIFFERENCE = 0.5;
const NOT_COMPARED = 0.5;

function buildQuestion(details: string[]) {
  const noted = details.length
    ? ` These were noted on the real one, so take each of them in turn: ${details.join('; ')}.`
    : '';

  return `Picture 1 is a real garment, cut out of a photo taken at home. Hard shadows, the colour of a lamp, creases, a hanger, a person who wears it, their other clothes and leftover pieces of the background belong to the photo, not to the garment. Picture 2 is computer-made and should show the very same garment, laid out neatly.
Compare detail by detail, from the top edge to the bottom edge and along both sides, also cloth, colour, pattern, every visible word, cut and proportions.${noted} Add every other detail you see on the real one, and every detail that only picture 2 has. How it is laid out, creases and light may differ, and so may what picture 1 does not show.
seen: for each detail what it is, then in made what picture 2 shows at that very place, and only then whether it is the same.
differences: only real differences of the garment, one each, in at most 12 plain words, with their weight: "big" for a detail that is missing, added or in another place, "small" for one that is only a little different. overall: "same" if its owner would notice nothing, "close" for one or two small differences, "different" otherwise.`;
}

interface Judgement extends Verdict {
  mistakes: string[];
}

function noteFor(overall: Comparison['overall'], mistakes: string[]) {
  if (mistakes.length) {
    return `${mistakes.slice(0, 3).join('. ')}.`;
  }

  return overall === 'same' ? 'Every part matches.' : 'It doesn’t look like the same item.';
}

function listDifferences({ seen, differences }: Comparison): Comparison['differences'] {
  if (differences.length) {
    return differences;
  }

  return seen
    .filter(({ same }) => !same)
    .map(({ detail, made }) => ({ what: `${detail}: ${made}`, weight: 'big' }));
}

function getJudgementFrom(comparison: Comparison): Judgement {
  const { overall } = comparison;
  const differences = listDifferences(comparison);
  const hasBigDifference = differences.some(difference => difference.weight === 'big');
  const score = hasBigDifference ? Math.min(SCORE[overall], WITH_A_BIG_DIFFERENCE) : SCORE[overall];
  const mistakes = differences.map(difference => difference.what.replace(/[.\s]+$/, ''));

  const check: Check = {
    name: 'Same item',
    ok: overall === 'same' && !mistakes.length,
    note: noteFor(overall, mistakes),
  };

  return { score, checks: [check], mistakes };
}

async function judgeSameGarment(
  context: AppContext,
  { real, details }: ProductPictureOrder,
  made: Buffer,
): Promise<Judgement> {
  if (hasReader(context)) {
    try {
      const comparison = await askAI(context, {
        what: 'judge',
        images: [real, made],
        schema: Comparison,
        text: buildQuestion(details),
      });

      return getJudgementFrom(comparison);
    } catch (error) {
      context.log.warn({ err: String((error as Error)?.message) }, 'no second look at a picture');
    }
  }

  const note = 'Couldn’t compare it with your photo. Look closely.';

  return {
    score: NOT_COMPARED,
    checks: [{ name: 'Same item', ok: false, note }],
    mistakes: [],
  };
}

type Candidate = FlatLay['candidates'][number];

const SAME_ENOUGH = 0.4;
export const GOOD = 0.8;

interface ProductPictureOrder {
  item: Item;
  real: Buffer;
  closeup?: Buffer | null;
  back?: Buffer | null;
  details: string[];
  model: Model;
  book: Book;
  tell: (step: string) => void;
}

async function checkVersion(
  context: AppContext,
  order: ProductPictureOrder,
  made: Buffer,
): Promise<CheckedVersion> {
  const { real, model } = order;
  const cut = await createTile(made);
  const matched = await matchClothColour(real, cut);
  const image = matched?.image ?? cut;
  const { score, checks, mistakes } = await judgeSameGarment(context, order, image);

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
      ? [...checks, { name: 'Colour', ok: true, note: 'Colour corrected to match your photo.' }]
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
  const { item, closeup, back, details, model, book } = order;
  const images = [await addBackground(order.real, item.hex)];
  const references: References = { details, mistakes: round.mistakes };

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

async function drawBetterOne(context: AppContext, order: ProductPictureOrder, mistakes: string[]) {
  order.tell('Making a better one');

  try {
    return await drawRound(context, order, { key: 'again', mistakes });
  } catch (error) {
    const isOver = (error as { final?: boolean })?.final && !(error instanceof Gone);
    if (!isOver) {
      throw error;
    }

    context.log.warn({ err: String((error as Error).message) }, 'no better picture');
    return [];
  }
}

const sortBestFirst = (versions: CheckedVersion[]) =>
  [...versions].sort((a, b) => b.score - a.score || a.mistakes.length - b.mistakes.length);

export async function drawProductPicture(
  context: AppContext,
  order: ProductPictureOrder,
): Promise<{ candidates: Candidate[]; problem?: string }> {
  order.tell('Making the product picture');
  let versions = await drawRound(context, order, { key: 'flat' });
  const best = sortBestFirst(versions)[0];
  if (best?.mistakes.length) {
    versions = [...versions, ...(await drawBetterOne(context, order, best.mistakes.slice(0, 5)))];
  }

  const candidates = sortBestFirst(versions)
    .filter(version => version.media)
    .map(({ mistakes: _mistakes, ...candidate }) => candidate);
  if (candidates.length) {
    return { candidates };
  }

  const notes = versions.flatMap(version => version.checks.filter(check => !check.ok));
  const problem = [...new Set(notes.flatMap(check => check.note ?? []))].slice(0, 2).join(' ');
  return { candidates, problem };
}
