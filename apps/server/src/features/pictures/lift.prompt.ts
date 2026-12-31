import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import type { Item } from '@komoda/domain/types.ts';
import { z } from 'zod';
import { getGarmentName } from './garment-name.ts';
import { getBackgroundColour } from './ground.ts';
import { toPlainText } from './plain-text.ts';

export type LiftedItem = Partial<Item> & Pick<Item, 'type'>;

export type Source = 'shop' | 'home';

const describeSource = (source: Source) => (source === 'home' ? 'its owner' : 'a shop');

interface PromptOptions {
  source?: Source;
  views: number;
  details?: string[];
  wrong?: string[];
}

export function buildLiftPrompt(
  item: LiftedItem,
  { source = 'shop', views, details, wrong }: PromptOptions,
): string {
  const name = getGarmentName(item);
  const article = /^[aeiou]/.test(name) ? 'an' : 'a';
  const ownName = item.name && toPlainText(item.name, 60);
  const called = ownName ? `, ${source === 'home' ? 'called' : 'sold as'} "${ownName}"` : '';

  return `Picture 1 is from ${describeSource(source)}. Somebody wears one garment in it, ${article} ${name}${called}.${getOtherViews(views)}
Make a plain catalogue picture of only this garment, taken off: ${getLayout(item)}, creases smoothed by hand, the whole piece in the frame with an even margin, on an empty even ground of colour ${getBackgroundColour(item.hex ?? '#808080')}, soft even daylight, almost no shadow.
Leave out the person entirely: no skin, hair, hands, head or body shape inside it. Leave out every other piece of clothing, also what is worn under or over it, and bags, belts and jewellery that are not part of it. No hanger, dummy, props, text, size note, border or watermark.
Where an arm, hair or other clothes cover a part of it, continue the garment as the other pictures show it. Where no picture shows it, continue it plainly and add no details.
It must be the same garment, not a similar one: exact cut, length and width, and every detail of it, however small, in the same number, size and place. What opens or hides when somebody moves is still there when it lies flat.${getPatternRule(item.pattern)} Keep the colour and the weave of the cloth. Words and logos stay letter for letter, in the same place and size.${getDetailList(details)}${getEarlierMistakes(wrong)}`;
}

function getOtherViews(views: number) {
  if (!views) {
    return '';
  }

  const others = views === 1 ? 'picture shows' : `${views} pictures show`;
  return ` The other ${others} the same garment: from another side, on somebody else or from close by. Use them to understand how it is made.`;
}

function getLayout(item: LiftedItem) {
  const place = getSlot(item);
  if (place === 'shoes') {
    return 'the pair side by side, seen from slightly above';
  }
  if (item.type === 'bag') {
    return 'standing upright, seen straight from the front';
  }

  const hasSleeves = ['top', 'mid', 'outer', 'full'].includes(place);
  const closed = hasSleeves
    ? ', closed as it is made to be closed, sleeves relaxed at the sides'
    : '';

  return `laid flat, front side up, seen straight from above, upright and straight${closed}`;
}

const PATTERN_WORDS: Record<string, string> = {
  stripe: 'stripes',
  check: 'checks',
  print: 'print',
  colourblock: 'colour blocks',
};

const getPatternRule = (pattern: Item['pattern'] | undefined) =>
  pattern && pattern !== 'plain'
    ? ` Keep the ${PATTERN_WORDS[pattern]} exactly: same colours, same size, same places.`
    : '';

const getDetailList = (details: string[] = []) =>
  details.length ? ` It has: ${details.join('; ')}.` : '';

const getEarlierMistakes = (wrong: string[] = []) =>
  wrong.length
    ? `\nAn earlier try got this wrong, so take special care of it: ${wrong.map(mistake => toPlainText(mistake, 120)).join('; ')}.`
    : '';

export const Judgement = z.object({
  person: z.boolean(),
  others: z.boolean(),
  parts: z
    .array(
      z.object({
        part: z.string().max(160),
        made: z.string().max(200),
        same: z.boolean(),
        note: z.string().max(160).nullable(),
      }),
    )
    .max(50),
  overall: z.enum(['same', 'close', 'different']),
});

export function buildJudgePrompt(
  name: string,
  pictures: number,
  details: string[],
  source: Source = 'shop',
) {
  const shown = pictures === 1 ? 'picture is' : `${pictures} pictures are`;

  const hint =
    source === 'home'
      ? ' The light of the room may tint the first pictures, so a slightly different shade is not a difference.'
      : '';

  const noted = details.length
    ? ` These details were noted on the real one, so take each of them in turn: ${details.join('; ')}.`
    : '';

  return `The first ${shown} from ${describeSource(source)} and show one garment, "${name}", worn by somebody or from close by. The last picture is computer-made and should show that very same garment alone, laid flat. person: any part of a person can be seen in the last picture. others: another piece of clothing can be seen in it. Then compare the garment detail by detail, from the top edge to the bottom edge and along both sides.${noted} Add every other detail you see on the real one, and every detail that only the last picture has. Creases, light, and how open or closed it is may differ, and so may parts that none of the first pictures shows.${hint} parts: for each detail say in part what it is, then in made what the last picture shows at that very place, and only then whether it is the same. Missing, added, moved, or of another number, size or shape is not the same; then say in note in at most 12 plain words what differs. overall: "same" if nobody would notice a difference, "close" for one small difference, "different" otherwise.`;
}
