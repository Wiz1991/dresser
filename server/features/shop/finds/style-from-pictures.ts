// What somebody's style looks like, read from the pictures of the clothes they wear most, and kept until those clothes change.
import sharp from 'sharp';
import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { AppError } from '../../../../domain/fail.ts';
import type { Item } from '../../../../domain/types.ts';
import { askAI } from '../../../ai/ask.ts';
import type { AppContext } from '../../../context.ts';
import { contactSheet } from './contact-sheet.ts';
import { DESCRIBE_STYLE } from './finds.prompt.ts';
import { StyleReply } from './finds.schema.ts';

export const STYLE = 'finds:style';
const MOST_PIECES = 40;
/** With fewer pictures than this there is no style to see. */
const FEWEST_PIECES = 5;
/** So many other pieces among the most worn, and it is time to look again. */
const CHANGES = 5;

export interface SeenStyle {
  at: number;
  summary: string;
  likes: string[];
  avoids: string[];
  /** The pieces it was read from. */
  pieces: string[];
  /** In the person's own words. Then nothing is read from pictures any more. */
  corrected?: string;
}

const getPicture = ({ photos }: Item) => photos.cut ?? photos.flat ?? photos.shop ?? photos.front;

/** Pieces with a picture, the most worn first. Clothes for home and sport say little about style. */
export function mostWorn(items: Item[]): Item[] {
  return items
    .filter(item => item.status !== 'away' && !item.home && !item.sport)
    .filter(item => getSlot(item) !== 'base' && getPicture(item))
    .sort((a, b) => (b.total || 0) - (a.total || 0))
    .slice(0, MOST_PIECES);
}

/** A picture that is there and can be opened, or null. One damaged file must not stop everything else. */
export async function readPicture(context: AppContext, id: string): Promise<Buffer | null> {
  try {
    const picture = await context.media.read(id);
    await sharp(picture).resize(8).toBuffer();
    return picture;
  } catch {
    return null;
  }
}

interface NumberedSheet {
  sheet: Buffer;
  /** The pieces on the sheet: number 1 is the first. Those without a readable picture are missing. */
  shown: Item[];
}
export async function numberedSheet(
  context: AppContext,
  pieces: Item[],
): Promise<NumberedSheet | null> {
  const pictures: Buffer[] = [];
  const shown: Item[] = [];
  for (const piece of pieces) {
    const picture = await readPicture(context, getPicture(piece)!);
    if (picture) {
      pictures.push(picture);
      shown.push(piece);
    }
  }
  return pictures.length < FEWEST_PIECES ? null : { sheet: await contactSheet(pictures), shown };
}
export const wardrobeSheet = async (context: AppContext, pieces: Item[]) =>
  (await numberedSheet(context, pieces))?.sheet ?? null;

export const savedStyle = (context: AppContext) => context.store.getValue<SeenStyle>(STYLE);

function needsAnotherLook(style: SeenStyle, pieces: Item[]): boolean {
  const known = new Set(style.pieces);
  return pieces.filter(piece => !known.has(piece.id)).length >= CHANGES;
}

/** The saved description, or a new one when the clothes have changed. Null when there is nothing to see. */
export async function readStyle(
  context: AppContext,
  pieces: Item[],
  sheet: Buffer | null,
): Promise<SeenStyle | null> {
  const saved = savedStyle(context);
  if (saved && (saved.corrected || !needsAnotherLook(saved, pieces))) {
    return saved;
  }
  if (!sheet) {
    return saved;
  }
  try {
    const reply = await askAI(context, {
      what: 'finds:style',
      job: 'look',
      system: DESCRIBE_STYLE,
      images: [sheet],
      text: 'The numbered pictures are the clothes this person wears most. Describe their style.',
      schema: StyleReply,
      maxTokens: 3000,
    });
    const style: SeenStyle = {
      at: Date.now(),
      summary: reply.summary.trim().slice(0, 500),
      likes: reply.likes.slice(0, 7),
      avoids: reply.avoids.slice(0, 7),
      pieces: pieces.map(piece => piece.id),
    };
    context.store.setValue(STYLE, style);
    return style;
  } catch (error) {
    if (error instanceof AppError && error.code === 'ai_cannot') {
      return saved; // a model without eyes can still search
    }
    throw error;
  }
}

/** Replaces the description with the person's own words. Empty words bring back what the pictures say. */
export function correctStyle(context: AppContext, words: string | null) {
  const { store } = context;
  return store.change(() => {
    const style = savedStyle(context) ?? {
      at: 0,
      summary: '',
      likes: [],
      avoids: [],
      pieces: [],
    };
    const { corrected: _, ...seen } = style;
    if (words) {
      store.setValue(STYLE, { ...seen, at: Date.now(), corrected: words });
    } else {
      store.setValue(STYLE, seen.at ? seen : null);
    }
  }, 'Changed');
}
