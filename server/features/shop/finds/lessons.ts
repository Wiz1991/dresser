import { getSlot, TYPES } from '../../../../domain/clothes/kinds.ts';
import { capitalise } from '../../../../domain/clothes/names.ts';
import { getCut, getRuleName } from '../../../../domain/stylist/rules.ts';
import { getTone } from '../../../../domain/stylist/tones.ts';
import type { Cut, Deal, GarmentType, Item, Refusal, Tone } from '../../../../domain/types.ts';
import { formatPrice } from '../product-page.ts';

export const FORGOTTEN = 'finds:forgotten';
const TIMES = 2;

export interface Lesson {
  key: string;
  refusal: Exclude<Refusal, 'have'>;
  words: string;
  type?: GarmentType;
  tone?: Tone;
  cut?: Cut;
  price?: number;
}

export type Forgotten = Record<string, number>;

function getLessonIn(deal: Deal): Lesson | null {
  const item = deal.item as Item | undefined;
  if (!item?.type || !deal.refused) {
    return null;
  }

  const { type } = item;

  switch (deal.refused) {
    case 'style':
      return { key: `style:${type}`, refusal: 'style', type, words: getRuleName({ type }) };
    case 'colour': {
      const tone = getTone(item.hex);
      return { key: `colour:${tone}`, refusal: 'colour', tone, words: capitalise(tone) };
    }
    case 'fit': {
      const cut = getCut(item);
      const words = cut && getRuleName({ slot: getSlot(item), cut });

      return words
        ? { key: `fit:${getSlot(item)}:${cut}`, refusal: 'fit', type, cut, words }
        : null;
    }
    case 'price':
      return {
        key: `price:${type}`,
        refusal: 'price',
        type,
        price: deal.price,
        words: `${getRuleName({ type })} from ${formatPrice(deal.price, deal.currency)}`,
      };
    default:
      return null;
  }
}

export function getLessonsFrom(deals: Deal[], forgotten: Forgotten = {}): Lesson[] {
  const answers = new Map<string, Lesson[]>();

  for (const deal of deals) {
    const lesson = deal.state === 'hidden' ? getLessonIn(deal) : null;
    if (lesson && (deal.discarded ?? 0) > (forgotten[lesson.key] ?? 0)) {
      answers.set(lesson.key, [...(answers.get(lesson.key) ?? []), lesson]);
    }
  }

  return [...answers.values()]
    .filter(same => same.length >= TIMES)
    .map(same => same.reduce((a, b) => ((b.price ?? 0) < (a.price ?? 0) ? b : a)));
}

export function goesAgainst(lesson: Lesson, item: Item, price: number): boolean {
  switch (lesson.refusal) {
    case 'style':
      return item.type === lesson.type;
    case 'colour':
      return getTone(item.hex) === lesson.tone;
    case 'fit':
      return TYPES[item.type].slot === TYPES[lesson.type!].slot && getCut(item) === lesson.cut;
    case 'price':
      return item.type === lesson.type && price >= lesson.price!;
  }
}

export function getProductKey(shop: string, title: string, colour = ''): string {
  const colourWords = new Set(colour.toLowerCase().split(/[^\p{L}\p{N}]+/u));

  const name = title
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word && !colourWords.has(word));

  return `${shop.toLowerCase()} ${name.join(' ')}`;
}

export const refusedProducts = (deals: Deal[]) =>
  new Set(
    deals
      .filter(deal => deal.state === 'hidden')
      .map(deal => getProductKey(deal.shop, deal.title, deal.item?.colour)),
  );
