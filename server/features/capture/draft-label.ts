// A care label on its way into a garment: its pages, the codes on them, and the facts it adds.

import { AppError } from '../../../domain/fail.ts';
import { CARE_RULES } from '../../../domain/laundry/care-rules.ts';
import type { Draft, Item, ItemPhotos } from '../../../domain/types.ts';
import { askAI } from '../../ai/ask.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import type { LabelClues } from '../imports/product-finder/product-finder.agent.ts';
import { labelAnswer } from './care-label.schema.ts';
import { checkLabel, type LabelRead, NOTHING_READ } from './check-label.ts';
import { isValidEan, readCodes } from './codes.ts';
import { FACTS, mergeFacts } from './merge-facts.ts';
import { parseProductLink } from './product-link.ts';

const rules = Object.entries(CARE_RULES)
  .map(([rule, words]) => `${rule} (${words})`)
  .join(', ');
const LABEL_PROMPT = `Transcribe this garment label exactly. Copy numbers and words as printed; do not correct or complete them. Several pictures are parts of the same label, or other labels and tags on the same garment: the fibres may be on one, the symbols on another and the brand on a third. Give one answer for all of them together.
- parts: the fibres of each part with the percentages as printed, fibre names in English lower case ("cotton", "elastane", "polyamide", "merino wool"). The main fabric is "shell". Several languages usually repeat the same list: give it once.
- wash, temp, tumble, iron, bleach: from the words or the care symbols. A tub with a number is a machine wash at that temperature, two lines under it or the word wool means "wool", a hand in the tub "hand", only a circle "dryclean". A crossed-out symbol means it is not allowed. Look at each symbol by itself: a cross belongs only to the symbol it lies on. An iron with one dot is low, with two or three dots or none medium or high.
- bars: how many lines are under the tub, 0, 1 or 2. Words such as gentle, mild or delicate cycle count as 1. null when there is no tub or its lower edge cannot be seen clearly: a missed line shrinks clothes.
- dots: how many dots are in the circle of the tumble dryer symbol, 1 or 2. Words such as low heat count as 1, normal heat as 2. null when there are none or they cannot be counted for certain: too much heat shrinks clothes.
- rules: the care instructions given in words beside the symbols, from this list: ${rules}. "Wash separately or with like colours" is both alone and like-colours. Only what the label says.
- size: the size people shop by, such as S or 32/34. Take a national size such as 170-88-75 only when it is the only one printed.
- code: the style or article number. Where numbers stand without a word, it is the one that is printed twice or beside the product name. Never an RN or CA registration number.
- numbers: every number of six digits or more on the label, the style number too, but not RN and CA numbers.
- brand: only when printed on the label.
- maker: the company printed on it, with its website, town and RN or CA number, copied. It helps to find out whose garment it is.
- product and colour: the name of the product and of its colour, only when the label prints them in words.
- origin: the country it was made in, in English.
- null for whatever cannot be read. A wrong percentage is worse than a missing one. Never add a fibre that is not printed.`;

async function readLabel(context: AppContext, pages: Buffer[]): Promise<LabelRead> {
  if (!hasAI()) {
    return NOTHING_READ;
  }
  try {
    const answer = await askAI(context, {
      what: 'label',
      job: 'label',
      // with little thinking it missed the line under the tub and the dots in the iron once in four tries
      effort: 'medium',
      // the whole question goes with the pictures: that is how the models were compared
      text: LABEL_PROMPT,
      images: pages,
      schema: labelAnswer,
    });
    return checkLabel(answer);
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    return error.code === 'unreadable' ? NOTHING_READ : { ...NOTHING_READ, notes: [error.message] };
  }
}

/* ---------- pages ---------- */
/** Labels are little books, and a garment often has more than one. */
const MOST_PAGES = 6;
/** The newest page comes first. */
export const getLabelPages = (photos?: ItemPhotos): string[] =>
  [photos?.label, ...(photos?.labelMore ?? [])].filter(page => !!page) as string[];

/** Puts new label photos before the ones that are there. All of them are read together. */
export function addLabelPages({ photos = {} }: Partial<Item>, added: string[]): ItemPhotos {
  const { labelMore: _, ...others } = photos;
  const pages = [...new Set([...added, ...getLabelPages(photos)])].slice(0, MOST_PAGES);
  const [label, ...labelMore] = pages;
  return { ...others, label, ...(labelMore.length && { labelMore }) };
}

/** Facts that only the label gives. The name and the colour stay: they can be seen on the garment too. */
const ONLY_ON_LABEL = {
  brand: '',
  comp: [],
  care: undefined,
  careRules: undefined,
  origin: undefined,
  size: '',
  code: undefined,
} satisfies Partial<Item>;

/** Takes one photo of the label away, with everything the label said: it may have been the label of something else. The photos that are left are to be read again. */
export function removeLabelPage<T extends Partial<Item>>(item: T, page: string): T {
  const { label: _, labelMore: __, ...others } = item.photos ?? {};
  const [label, ...labelMore] = getLabelPages(item.photos).filter(other => other !== page);
  const src = { ...item.src };
  // a doubtful reading is kept as a guess, and so is what a search found at a shop
  const fromLabel = (Object.keys(ONLY_ON_LABEL) as (keyof typeof ONLY_ON_LABEL)[]).filter(
    fact => src[fact] === 'label' || (src[fact] === 'guess' && !item.url),
  );
  for (const fact of fromLabel) {
    delete src[fact];
  }
  return {
    ...item,
    ...Object.fromEntries(fromLabel.map(fact => [fact, ONLY_ON_LABEL[fact]])),
    src,
    photos: { ...others, ...(label && { label }), ...(labelMore.length && { labelMore }) },
  };
}
/** What a reading says beside the facts. */
const LABEL_NOTE =
  /^(?:Check the fibres|Check .* on the label|Labels are not read|Fibres add up|Lining:|Filling:|Trim:|Another part:|Retake the label)/;

export function removeDraftLabelPage(draft: Draft, page: string): Draft {
  const item = removeLabelPage(draft.item, page);
  const isGone = (fact: string) =>
    !!draft.item.src?.[fact as 'comp'] && !item.src?.[fact as 'comp'];
  return {
    ...draft,
    item,
    unsure: draft.unsure.filter(fact => !isGone(fact)),
    notes: draft.notes?.filter(note => !LABEL_NOTE.test(note)),
  };
}
/** Whether a reading of these pages still counts, or one of them was deleted while it was read. */
export const hasPages = (photos: ItemPhotos | undefined, pages: string[]) =>
  pages.every(page => getLabelPages(photos).includes(page));

/* ---------- reading ---------- */
/** What the label says, and what it gives to look the product up with. */
export async function readLabelPhotos(
  context: AppContext,
  photos: string[],
): Promise<{ label: LabelRead; clues: LabelClues }> {
  const pages = await Promise.all(photos.map(photo => context.media.read(photo)));
  const [label, codes] = await Promise.all([readLabel(context, pages), codesOn(pages)]);

  const link = codes.map(parseProductLink).find(found => !!found);
  const ean = link?.ean ?? codes.find(isValidEan);
  if (label.item.code === link?.batch) {
    delete label.item.code;
  }
  const { code, brand, name, colour, size } = label.item;
  const numbers = label.numbers.filter(number => number !== link?.batch && number !== code);
  if (!code && ean) {
    label.item.code = ean;
  }
  return {
    label,
    clues: {
      ...(brand && { brand }),
      ...(link?.site && { site: link.site }),
      ...(name && { product: name }),
      ...(code && { style: code }),
      ...(numbers.length && { numbers }),
      ...(ean && { ean }),
      ...(label.maker && { maker: label.maker }),
      ...(colour && { colour }),
      ...(size && { size }),
    },
  };
}
async function codesOn(pages: Buffer[]): Promise<string[]> {
  const found = await Promise.all(pages.map(page => readCodes(page, 2500).catch(() => [])));
  return found.flat().map(code => code.text);
}

/* ---------- into the garment ---------- */
export const getLabelFacts = (label: LabelRead): Partial<Item> => ({
  ...label.item,
  src: Object.fromEntries(Object.keys(label.item).map(fact => [fact, 'label'])),
});

/** A label read now beats the one read before, but never what the person typed. */
export function mergeLabel<T extends Partial<Item>>(had: T, facts: Partial<Item>): T {
  const src = { ...had.src };
  for (const fact of FACTS) {
    if (src[fact] === 'label' && facts.src?.[fact] === 'label') {
      src[fact] = 'guess';
    }
  }
  return mergeFacts({ ...had, src }, facts);
}

const CHECKED_BY_PERSON = ['comp', 'care'] as const;

/** `unread`: what to say when nothing was read. `settled`: earlier notes that this reading answers. */
export function addLabel(
  draft: Draft,
  label: LabelRead,
  notes: { unread?: string; settled: string[] },
): Partial<Draft> {
  const item = mergeLabel(draft.item, getLabelFacts(label));
  const isFromLabel = (fact: string) => item.src?.[fact as 'comp'] === 'label';
  const doubts = [
    ...draft.unsure.filter(fact => !isFromLabel(fact)),
    // nobody else read it, and a wrong one ruins clothes
    ...CHECKED_BY_PERSON.filter(fact => label.item[fact] && isFromLabel(fact)),
  ];
  const said = [
    ...(draft.notes ?? []).filter(note => !notes.settled.includes(note)),
    ...label.notes,
    ...(notes.unread ? [notes.unread] : []),
  ];
  return {
    item,
    unsure: [...new Set(doubts)],
    notes: [...new Set(said)],
  };
}
