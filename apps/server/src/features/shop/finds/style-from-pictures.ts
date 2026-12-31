import { AppError } from '@komoda/domain/app-error.ts';
import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import type { Item } from '@komoda/domain/types.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { askAI } from '../../../ai/ask.ts';
import type { AppContext } from '../../../context.ts';
import { createContactSheet } from './contact-sheet.ts';
import { DESCRIBE_STYLE } from './finds.prompt.ts';
import { StyleReply } from './finds.schema.ts';

export const STYLE = 'finds:style';
const MOST_PIECES = 40;
const FEWEST_PIECES = 5;
const CHANGES = 5;

export interface SeenStyle {
  at: number;
  summary: string;
  likes: string[];
  avoids: string[];
  pieces: string[];
  corrected?: string;
}

const getPicture = ({ photos }: Item) =>
  photos.cut ?? photos.flat ?? photos.shop ?? photos.front ?? photos.back;

export function getMostWorn(items: Item[]): Item[] {
  return items
    .filter(item => item.status !== 'away' && !item.home && !item.sport)
    .filter(item => getSlot(item) !== 'base' && getPicture(item))
    .sort((a, b) => (b.total || 0) - (a.total || 0))
    .slice(0, MOST_PIECES);
}

export async function readPicture(context: AppContext, id: string): Promise<Buffer | null> {
  try {
    const picture = await context.media.read(id);
    await openImage(picture).resize(8).toBuffer();
    return picture;
  } catch {
    return null;
  }
}

interface NumberedSheet {
  sheet: Buffer;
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

  return pictures.length < FEWEST_PIECES
    ? null
    : { sheet: await createContactSheet(pictures), shown };
}

export const getWardrobeSheet = async (context: AppContext, pieces: Item[]) =>
  (await numberedSheet(context, pieces))?.sheet ?? null;

export const getSavedStyle = (context: AppContext) => context.store.getValue<SeenStyle>(STYLE);

function needsAnotherLook(style: SeenStyle, pieces: Item[]): boolean {
  const known = new Set(style.pieces);
  return pieces.filter(piece => !known.has(piece.id)).length >= CHANGES;
}

export async function readStyle(
  context: AppContext,
  pieces: Item[],
  sheet: Buffer | null,
): Promise<SeenStyle | null> {
  const saved = getSavedStyle(context);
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
      return saved;
    }

    throw error;
  }
}

export function correctStyle(context: AppContext, words: string | null) {
  const { store } = context;

  return store.change(() => {
    const style = getSavedStyle(context) ?? {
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
