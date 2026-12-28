// Advice from a model: what suits the person, how their own clothes work on them, and what is worth buying.

import { z } from 'zod';
import { createItem } from '../../../domain/clothes/item-from.ts';
import { TYPES } from '../../../domain/clothes/kinds.ts';
import { judgePiece } from '../../../domain/stylist/judge.ts';
import { getPerson } from '../../../domain/stylist/person.ts';
import type { Advice, Item } from '../../../domain/types.ts';
import { askAI } from '../../ai/ask.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import type { AppContext } from '../../context.ts';
import { mostWorn, numberedSheet, readPicture } from '../shop/finds/style-from-pictures.ts';
import { describePerson } from './describe-person.ts';
import { readNewPhotos } from './read-photos.ts';

const GIVE_ADVICE = `You are a professional personal stylist who dresses one private client from their own wardrobe. Judge what suits this person: proportions, colouring next to the face, the age they come across as, the life they lead, and above all what they already like to wear.
Suggest single pieces to buy only when they earn their place: each must suit this person, go with at least three things they own, and be something they would really put on. Never fill a category because it is empty. Never repeat something they own. Stay near their own style and take one small step at most.
When they come across as young, keep it clean, current and well fitted: nothing that belongs on somebody twenty years older, and nothing childish.
Write plainly to the person. Never guess at ethnicity, health or weight, never judge looks, and never flatter. sum is at most 60 words: what works on them, and why. suits and avoid are up to five phrases each, at most six words, about cut, length, cloth and colour on this person. What they said they like comes before convention: then say how to wear it, not that they should not.
pieces is about the numbered pictures of their own clothes, when there are any: up to three that work best on them, and up to three that work less, with how to wear those better. Its text is at most 14 words, about this piece on this person. why is at most 14 words, about this person and this piece, not general praise. hex is the exact colour of the cloth. dressiness runs from 1, the sofa, to 5, black tie. cut is null for shoes and accessories. Give up to six ideas, best first, or fewer.`;

const TEXTURES = [
  'jersey',
  'rib',
  'cable',
  'waffle',
  'cord',
  'twill',
  'denim',
  'oxford',
  'knit',
  'melange',
  'fleece',
  'leather',
  'satin',
  'linen',
] as const;
const Idea = z.object({
  type: z.enum(Object.keys(TYPES) as [keyof typeof TYPES]),
  name: z.string(),
  colour: z.string(),
  hex: z.string(),
  texture: z.enum(TEXTURES),
  pattern: z.enum(['plain', 'stripe', 'check', 'print', 'colourblock']),
  cut: z.enum(['slim', 'straight', 'wide']).nullable(),
  dressiness: z.number(),
  fibre: z.string(),
  rain: z.boolean(),
  why: z.string(),
});
const AboutPiece = z.object({ number: z.number().int(), works: z.boolean(), text: z.string() });
const AdviceReply = z.object({
  sum: z.string(),
  suits: z.array(z.string()).nullable(),
  avoid: z.array(z.string()).nullable(),
  pieces: z.array(AboutPiece).nullable(),
  ideas: z.array(Idea),
});
type SaidIdea = z.infer<typeof Idea>;
type SaidAboutPiece = z.infer<typeof AboutPiece>;

/** Asks for advice and keeps it. The rules have the last word on every idea. `photos` only when the person asked for that. */
export async function createAdvice(
  context: AppContext,
  { photos = false }: { photos?: boolean } = {},
): Promise<Advice> {
  const { store } = context;
  if (photos) {
    await readWhatIsMissing(context);
  }
  const items = store.getAll('item');
  const before = store.getValue<Advice>('advice');
  const ofPerson = photos ? await picturesOfPerson(context) : [];
  const clothes = await numberedSheet(context, mostWorn(items));
  const reply = await askAI(context, {
    what: 'style',
    job: 'think',
    system: GIVE_ADVICE,
    images: [...ofPerson, ...(clothes ? [clothes.sheet] : [])],
    schema: AdviceReply,
    maxTokens: 10_000,
    text: [
      describePerson(context),
      sayPicturesOfPerson(ofPerson.length, before),
      clothes && 'The last picture shows the clothes they wear most, numbered.',
      'What suits this person, and what is worth buying?',
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
  const now = Date.now();
  const advice: Advice = {
    at: now,
    ...suitableIdeas(context, items, reply.ideas, now),
    suits: phrases(reply.suits),
    avoid: phrases(reply.avoid),
    pieces: clothes ? aboutPieces(reply.pieces ?? [], clothes.shown) : [],
    ...(reply.sum.trim() && { sum: reply.sum.trim().slice(0, 600) }),
  };
  store.change(() => store.setValue('advice', advice));
  return advice;
}

/** Advice goes on without it when it does not work. */
async function readWhatIsMissing(context: AppContext): Promise<void> {
  try {
    await readNewPhotos(context);
  } catch (error) {
    context.log.warn({ err: error }, 'the photos of the person were not read');
  }
}
async function picturesOfPerson(context: AppContext): Promise<Buffer[]> {
  const pictures: Buffer[] = [];
  for (const kind of ['face', 'front'] as const) {
    const photo = context.store.getAll('bodyphoto').find(one => one.kind === kind);
    const picture = photo && (await readPicture(context, photo.id));
    if (picture) {
      pictures.push(picture);
    }
  }
  return pictures;
}
function sayPicturesOfPerson(count: number, before?: Advice | null): string {
  if (count) {
    return `The first ${count === 1 ? 'picture shows' : 'two pictures show'} this person.`;
  }
  return before?.sum
    ? `What was seen in their photos before: ${quoteUntrustedText('before', before.sum)}`
    : '';
}

/* ---------- reading the answer ---------- */
const withoutStop = (text: string, length: number) =>
  text.trim().replace(/\.$/, '').slice(0, length);
const phrases = (said: string[] | null) =>
  (said ?? [])
    .map(phrase => withoutStop(phrase, 60))
    .filter(Boolean)
    .slice(0, 5);

/** What was said about their own clothes, tied to the piece behind each number. */
function aboutPieces(said: SaidAboutPiece[], shown: Item[]): NonNullable<Advice['pieces']> {
  const seen = new Set<string>();
  return said
    .flatMap(({ number, works, text }) => {
      const id = shown[number - 1]?.id;
      const words = withoutStop(text, 120);
      if (!id || !words || seen.has(id)) {
        return [];
      }
      seen.add(id);
      return [{ id, works, text: words }];
    })
    .slice(0, 6);
}

const MOST_IDEAS = 6;
/** Without what the rules say does not suit this person. */
function suitableIdeas(
  { store }: AppContext,
  items: Item[],
  said: SaidIdea[],
  now: number,
): Pick<Advice, 'ideas' | 'why'> {
  const who = getPerson(items, store.getSettings());
  const suitable = said
    .slice(0, 8)
    .map((idea, index) => ({ idea, item: ideaItem(idea, index, now) }))
    .filter(({ idea, item }) => isColour(idea.hex) && item.name && !judgePiece(item, who).no)
    .slice(0, MOST_IDEAS);
  const why: Record<string, string> = {};
  for (const { idea, item } of suitable) {
    const reason = withoutStop(idea.why, 120);
    if (reason) {
      why[item.id] = reason;
    }
  }
  return { ideas: suitable.map(({ item }) => item), why };
}
const isColour = (text: string) => /^#[0-9a-f]{6}$/i.test(text);

/** An idea as a garment that nobody owns yet, so that it can be drawn and judged like one. */
function ideaItem(idea: SaidIdea, index: number, now: number): Item {
  const hex = idea.hex.toLowerCase();
  return createItem(
    {
      id: `advice-${now.toString(36)}-${index}`,
      type: idea.type,
      name: idea.name.trim().slice(0, 80),
      colour: idea.colour.trim().slice(0, 40),
      hex,
      pattern: idea.pattern,
      texture: idea.texture,
      comp: idea.fibre ? [{ fibre: idea.fibre.trim().slice(0, 40), pct: 100 }] : [],
      f: Math.min(5, Math.max(1, idea.dressiness)),
      rain: idea.rain || undefined,
      art: { type: idea.type, color: hex, ...(idea.cut && { cut: idea.cut }) },
    },
    now,
  );
}
