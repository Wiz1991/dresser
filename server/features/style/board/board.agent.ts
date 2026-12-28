// Reads the pictures of a board: what is worn in each, and what all of them say about somebody's taste.

import { z } from 'zod';
import { getSlot, TYPES } from '../../../../domain/clothes/kinds.ts';
import { OCCASIONS } from '../../../../domain/clothes/occasions.ts';
import { describeProfile } from '../../../../domain/stylist/profile.ts';
import { toOneLine } from '../../../../domain/text.ts';
import type { Advice, LookPiece, Occasion, SavedLook } from '../../../../domain/types.ts';
import { askAI } from '../../../ai/ask.ts';
import { quoteUntrustedText } from '../../../ai/attachments.ts';
import type { AppContext } from '../../../context.ts';
import { contactSheet } from '../../shop/finds/contact-sheet.ts';
import { KIND_NOTES } from '../../wardrobe/kind-notes.ts';

const SEE_LOOKS = `You look at numbered pictures that somebody saved and write down the clothes in them, so that the same look can be put together from another wardrobe.
Look only at the clothes. Say nothing about the people in the pictures: not who they are, and nothing about their bodies or faces.
looks has one entry for each number. pieces lists every garment, pair of shoes and accessory that is clearly worn or laid out in that picture, from the coat down, each kind once. When there are several outfits in one picture, take the one that is seen best, and leave out what is shown beside the person.
type is the closest kind in the list. ${KIND_NOTES} colour is one or two everyday words. hex is the colour of the cloth itself in daylight, not of a shadow or a filter. pattern is colourblock when it has two or more large areas of different colours. cut is how wide it is, null when that cannot be seen.
style is what the whole outfit is. about is the look in at most 12 words: shapes, cloth and layers.
When a picture has no clothes to wear in it, such as a room, a meal, a face or only text, pieces is empty and about is empty.`;

const DESCRIBE_TASTE = `You are a personal stylist. A client saves pictures of looks they like on a board. You get these looks in words, newest first. Say what they have in common, and how this client can wear that.
words is at most 45 words, to the client: what repeats in cut, cloth, colour, layers and how smart it is. The newest looks count most. Name what is really there, not what is usual.
onYou is up to four phrases of at most ten words: how to get this look with the build and colouring of the client. Keep what they like and adapt it, never talk them out of it. Empty when nothing is known about them.`;

const Piece = z.object({
  type: z.enum(Object.keys(TYPES) as [keyof typeof TYPES]),
  colour: z.string(),
  hex: z.string(),
  pattern: z.enum(['plain', 'stripe', 'check', 'print', 'colourblock']),
  cut: z.enum(['slim', 'straight', 'wide']).nullable(),
});
type SeenPiece = z.infer<typeof Piece>;

const SeenLooks = z.object({
  looks: z.array(
    z.object({
      n: z.number().int(),
      style: z.enum(OCCASIONS as [Occasion, ...Occasion[]]),
      about: z.string(),
      pieces: z.array(Piece),
    }),
  ),
});

const Taste = z.object({ words: z.string(), onYou: z.array(z.string()) });

/** So few on one sheet that a collar can still be seen. */
export const PICTURES_AT_ONCE = 6;
const LARGE_CELL = 520;
const MOST_PIECES = 9;
const LOOKS_IN_WORDS = 60;

/* ---------- what is worn in each picture ---------- */
/** One of each kind, and only with a colour that can be compared. */
function tidyPieces(seen: SeenPiece[]): LookPiece[] {
  const pieces = new Map<string, LookPiece>();
  for (const { type, colour, hex, pattern, cut } of seen) {
    if (/^#[0-9a-f]{6}$/i.test(hex) && getSlot({ type }) !== 'base' && !pieces.has(type)) {
      pieces.set(type, {
        type,
        colour: toOneLine(colour, 40),
        hex: hex.toLowerCase(),
        pattern,
        ...(cut && { cut }),
      });
    }
  }
  return [...pieces.values()].slice(0, MOST_PIECES);
}

/** What is worn in each picture, in the same order. Without pieces when there are no clothes in it. */
export async function seeLooks(
  context: AppContext,
  pictures: Buffer[],
): Promise<Omit<SavedLook, 'id'>[]> {
  const count = pictures.length;
  const sheet = await contactSheet(pictures, LARGE_CELL);
  const { looks } = await askAI(context, {
    what: 'style:board',
    job: 'look',
    system: SEE_LOOKS,
    images: [sheet],
    text: `There ${count === 1 ? 'is 1 picture' : `are ${count} pictures`} on this sheet.`,
    schema: SeenLooks,
    maxTokens: 6000,
  });
  return pictures.map((_, index) => {
    const seen = looks.find(({ n }) => n === index + 1);
    return {
      style: seen?.style ?? 'casual',
      about: toOneLine(seen?.about ?? '', 120),
      pieces: tidyPieces(seen?.pieces ?? []),
    };
  });
}

/* ---------- what they have in common ---------- */
const inWords = ({ style, about, pieces }: SavedLook) => {
  const worn = pieces.map(({ type, colour, pattern, cut }) =>
    [cut, pattern !== 'plain' && pattern, colour, TYPES[type].label.toLowerCase()]
      .filter(Boolean)
      .join(' '),
  );
  return `${style}: ${about ? `${about}. ` : ''}${worn.join(', ')}`;
};

export async function describeTaste(context: AppContext, looks: SavedLook[]) {
  const { store } = context;
  const settings = store.getSettings();
  const profile = describeProfile({
    // what was read from pictures before is not a fact about the person
    settings: { ...settings, look: { ...settings.look, liked: undefined, board: undefined } },
    items: store.getAll('item'),
    advice: store.getValue<Advice>('advice') ?? undefined,
  });
  const { words, onYou } = await askAI(context, {
    what: 'style:board-taste',
    job: 'look',
    system: DESCRIBE_TASTE,
    text: [
      `The looks:\n${quoteUntrustedText('looks', looks.slice(0, LOOKS_IN_WORDS).map(inWords).join('\n'))}`,
      profile && `About the client:\n${quoteUntrustedText('client', profile)}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema: Taste,
    maxTokens: 2000,
  });
  return {
    words: toOneLine(words, 500),
    onYou: onYou
      .map(phrase => toOneLine(phrase, 90).replace(/\.$/, ''))
      .filter(Boolean)
      .slice(0, 4),
  };
}
