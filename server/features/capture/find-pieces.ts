import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { capitalise } from '../../../domain/clothes/names.ts';
import { getLanguageName, type Language } from '../../../domain/languages.ts';
import type { FoundPiece } from '../../../domain/photos/found-piece.ts';
import { askAI } from '../../ai/ask.ts';
import type { AppContext } from '../../context.ts';

const MOST_PIECES = 12;
const WHOLE = 1000;
const LEAST_SIDE = 0.04;
const MARGIN = 0.02;
const SAME_PLACE = 0.75;

const edge = z.number();

const FoundPieces = z.object({
  pieces: z.array(
    z.object({
      name: z.string(),
      left: edge,
      top: edge,
      right: edge,
      bottom: edge,
    }),
  ),
});

type Answer = z.infer<typeof FoundPieces>;

const howIn = (
  language: Language,
) => `Find every separate piece of clothing in one photo, so that each can be cut out and added to a wardrobe.
- Clothes, shoes, bags, hats, scarves and belts. A pair of shoes is one piece. Leave out socks, underwear, furniture and everything that is not worn.
- Leave out a piece when less than half of it can be seen.
- name: two to four plain words, sentence case, without brand or fibre, such as "Navy jumper" or "Chelsea boots".
- left, top, right, bottom: the edges of the smallest box around the whole piece, sleeves and legs included, in thousandths of the width or height of the photo, counted from its top left corner.
- At most ${MOST_PIECES} pieces, the largest first. An empty list when there are none.${language === 'en' ? '' : `\nWrite name in ${getLanguageName(language)}.`}`;

const limit = (value: number) => Math.min(1, Math.max(0, value));

function toBox({ left, top, right, bottom }: Answer['pieces'][number]): FoundPiece['box'] {
  const [startX, endX] = [left, right].map(at => at / WHOLE).sort((one, other) => one - other);
  const [startY, endY] = [top, bottom].map(at => at / WHOLE).sort((one, other) => one - other);
  const x = limit(startX - MARGIN);
  const y = limit(startY - MARGIN);
  return { x, y, width: limit(endX + MARGIN) - x, height: limit(endY + MARGIN) - y };
}

function getOverlap(one: FoundPiece['box'], other: FoundPiece['box']) {
  const width = Math.min(one.x + one.width, other.x + other.width) - Math.max(one.x, other.x);
  const height = Math.min(one.y + one.height, other.y + other.height) - Math.max(one.y, other.y);
  const shared = Math.max(0, width) * Math.max(0, height);
  return shared / (one.width * one.height + other.width * other.height - shared);
}

export function readPieces({ pieces }: Answer): FoundPiece[] {
  const found: FoundPiece[] = [];

  for (const piece of pieces) {
    const box = toBox(piece);
    const isTiny = Math.min(box.width, box.height) < LEAST_SIDE + 2 * MARGIN;
    const isTwice = found.some(other => getOverlap(other.box, box) > SAME_PLACE);

    if (!isTiny && !isTwice && found.length < MOST_PIECES) {
      found.push({ name: capitalise(piece.name.trim().slice(0, 60)) || 'Item', box });
    }
  }

  return found;
}

export async function findPieces(context: AppContext, picture: Buffer): Promise<FoundPiece[]> {
  const { language } = context.store.getSettings();

  const answer = await askAI(context, {
    what: 'pieces',
    system: howIn(language),
    text: 'Find the clothes in this photo.',
    images: [picture],
    schema: FoundPieces,
  });

  const pieces = readPieces(answer);

  if (!pieces.length) {
    throw new AppError(422, 'no_garment', 'No clothes found in this photo');
  }

  return pieces;
}
