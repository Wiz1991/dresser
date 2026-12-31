import { openImage } from '@komoda/images/open-image.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { hasReader } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { toPlainText } from './plain-text.ts';

const Answer = z.object({ details: z.array(z.string().max(200)).max(40) });

const LONGEST_LOOKED_AT = 1568;
const COLUMNS = 2;
const ROWS = 3;
const REACH = 1.2;

export async function cutCloseups(photo: Buffer): Promise<Buffer[]> {
  const { data, info } = await openImage(photo)
    .rotate()
    .flatten({ background: '#fff' })
    .jpeg({ quality: 92 })
    .toBuffer({ resolveWithObject: true });

  if (Math.max(info.width, info.height) <= LONGEST_LOOKED_AT) {
    return [];
  }

  const width = Math.floor((info.width / COLUMNS) * REACH);
  const height = Math.floor((info.height / ROWS) * REACH);
  const closeups: Promise<Buffer>[] = [];

  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const left = Math.round(((info.width - width) * column) / (COLUMNS - 1));
      const top = Math.round(((info.height - height) * row) / (ROWS - 1));
      closeups.push(openImage(data).extract({ left, top, width, height }).jpeg().toBuffer());
    }
  }

  return Promise.all(closeups);
}

export const buildDetailsPrompt = (name: string, closeups: number) =>
  `These pictures show one garment, "${name}".${closeups ? ` The last ${closeups} are close-ups of picture 1, from left to right and top to bottom, and overlap.` : ''} Note every detail that makes it this very garment and not a plain one of its kind, so that somebody who never saw it could make its front again.
Go slowly along it: the top edge, each sleeve or leg to its end, the middle, the left edge, the right edge, the bottom edge. Look at every opening, edge, seam and surface: what is cut open, folded, gathered, stitched, attached, printed or woven in, what has another colour, cloth or knit, how long and wide it is, and what is not the same on the left and the right. Small details count as much as big ones: a slit, a dart or one row of stitching is easily missed.
details: at most 24, one short phrase each, at most 14 words: what it is, how many, where exactly (left and right as in picture 1), and how big against the garment. Only what can really be seen; never guess. Leave out what only its back has, creases, shadows, the person and other clothes.`;

export async function noteDetails(
  context: AppContext,
  name: string,
  pictures: Buffer[],
): Promise<string[]> {
  if (!hasReader(context) || !pictures.length) {
    return [];
  }

  try {
    const closeups = await cutCloseups(pictures[0]);

    const { details } = await askAI(context, {
      what: 'judge',
      job: 'look',
      images: [...pictures, ...closeups],
      schema: Answer,
      text: buildDetailsPrompt(name, closeups.length),
    });

    return details.map(detail => toPlainText(detail, 120)).filter(Boolean);
  } catch (error) {
    context.log.warn({ err: String((error as Error)?.message) }, 'no details noted of a garment');
    return [];
  }
}
