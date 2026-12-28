// Pictures of looks somebody likes, turned into words and likes for their profile. The pictures are read once and not kept.
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { TYPES } from '../../../domain/clothes/kinds.ts';
import { AppError } from '../../../domain/fail.ts';
import { describeProfile } from '../../../domain/stylist/profile.ts';
import { getRuleName } from '../../../domain/stylist/rules.ts';
import { TONES } from '../../../domain/stylist/tones.ts';
import type { Advice, StyleRule } from '../../../domain/types.ts';
import { askAI } from '../../ai/ask.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import type { AppContext } from '../../context.ts';
import { contactSheet } from '../shop/finds/contact-sheet.ts';

const READ_LOOKS = `You are a personal stylist. A client shows you numbered pictures of looks they like. Say what these have in common, and how this client can wear that.
Look only at the clothes. Say nothing about the people in the pictures: not who they are, and nothing about their bodies or faces.
words is at most 45 words, to the client: what repeats in cut, cloth, colour, layers and how smart it is.
onYou is up to four phrases of at most ten words: how to get this look with the build and colouring of the client. Keep what they like and adapt it, never talk them out of it. Empty when nothing is known about them.
loves is up to five kinds of clothes that clearly repeat in at least two pictures, or that stand out when there is only one. Set only the fields that repeat, the rest is null.
When there are no clothes to see, words is empty.
When earlier pictures are described, the answer covers those and the new ones together.`;

const Love = z.object({
  type: z.enum(Object.keys(TYPES) as [keyof typeof TYPES]).nullable(),
  tone: z.enum(Object.keys(TONES) as [keyof typeof TONES]).nullable(),
  cut: z.enum(['slim', 'straight', 'wide']).nullable(),
  pattern: z.enum(['stripe', 'check', 'print', 'colourblock']).nullable(),
});
const LikedReply = z.object({
  words: z.string(),
  onYou: z.array(z.string()),
  loves: z.array(Love),
});
type Love = z.infer<typeof Love>;

export const MOST_PICTURES = 9;
const MOST_LOVES = 5;

const isFromPictures = (rule: StyleRule) => rule.from === 'pictures';

/** Likes for the rules behind every outfit and find. What the person said themselves stays, and is never contradicted. */
function rulesFrom(loves: Love[], own: StyleRule[]): StyleRule[] {
  const known = new Set(own.map(getRuleName));
  const rules: StyleRule[] = [];
  for (const { type, tone, cut, pattern } of loves) {
    const rule: StyleRule = {
      id: randomUUID().slice(0, 12),
      say: 'love',
      at: Date.now(),
      from: 'pictures',
      ...(type && { type }),
      ...(tone && { tone }),
      ...(cut && { cut }),
      ...(pattern && { pattern }),
    };
    const name = getRuleName(rule);
    if (name && !known.has(name) && rules.length < MOST_LOVES) {
      known.add(name);
      rules.push(rule);
    }
  }
  return rules;
}

const getSheet = (pictures: Buffer[]) =>
  contactSheet(pictures).catch(() => {
    throw new AppError(
      415,
      'bad_image',
      'One of the files is not a picture this app can read. JPEG, PNG and WebP work.',
    );
  });

export async function readLikedLooks(context: AppContext, pictures: Buffer[]) {
  const { store } = context;
  const settings = store.getSettings();
  const before = settings.look.liked;
  const profile = describeProfile({
    // what was read from earlier pictures is given below, not as a fact about the person
    settings: { ...settings, look: { ...settings.look, liked: undefined } },
    items: store.getAll('item'),
    advice: store.getValue<Advice>('advice') ?? undefined,
  });
  const reply = await askAI(context, {
    what: 'style:liked',
    system: READ_LOOKS,
    images: [await getSheet(pictures)],
    text: [
      `The numbered pictures are ${pictures.length} looks this client likes.`,
      profile && `About the client:\n${quoteUntrustedText('client', profile)}`,
      before && `Earlier pictures showed:\n${quoteUntrustedText('earlier', before.words)}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema: LikedReply,
    maxTokens: 3000,
  });
  const words = reply.words.trim().slice(0, 500);
  if (!words) {
    throw new AppError(422, 'no_clothes', 'No clothes were found in these pictures.');
  }
  return store.change(() => {
    const { look } = store.getSettings();
    const rules = look.rules ?? [];
    const own = rules.filter(rule => !isFromPictures(rule));
    const earlier = rules.filter(isFromPictures);
    const added = rulesFrom(reply.loves, [...own, ...earlier]);
    store.setSettings({
      look: {
        ...look,
        rules: [...own, ...[...added, ...earlier].slice(0, 2 * MOST_LOVES)],
        liked: {
          at: Date.now(),
          pictures: (before?.pictures ?? 0) + pictures.length,
          words,
          onYou: reply.onYou
            .map(phrase => phrase.trim().replace(/\.$/, '').slice(0, 90))
            .filter(Boolean)
            .slice(0, 4),
        },
      },
    });
  }, 'Added');
}

/** Takes back what was read from pictures. Likes the person added by hand stay. */
export const clearLikedLooks = ({ store }: AppContext) =>
  store.change(() => {
    const { liked: _, ...look } = store.getSettings().look;
    store.setSettings({
      look: { ...look, rules: (look.rules ?? []).filter(rule => !isFromPictures(rule)) },
    });
  }, 'Deleted');
