// Everything about the person and the wardrobe that goes with a question about style: no name, no brands, no prices.

import { getSlot } from '../../../domain/clothes/kinds.ts';
import { getKindName } from '../../../domain/clothes/names.ts';
import { EYES, getContrast, getSkinDepth, HAIRS } from '../../../domain/stylist/colouring.ts';
import { getDressAge, getPerson } from '../../../domain/stylist/person.ts';
import { getCut, getRuleName } from '../../../domain/stylist/rules.ts';
import { getBodyShape } from '../../../domain/stylist/shape.ts';
import { getNearestTone, getTone, TONES } from '../../../domain/stylist/tones.ts';
import { removeSpecialCharacters } from '../../../domain/text.ts';
import { DAY } from '../../../domain/time.ts';
import type { Item, LikedLooks, Look, Occasion, Settings, WearLog } from '../../../domain/types.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import type { AppContext } from '../../context.ts';

export function describePerson({ store }: AppContext): string {
  const settings = store.getSettings();
  const { look } = settings;
  const items = store.getAll('item').filter(item => item.status !== 'away');
  return [
    sayDepartment(settings),
    sayMeasurements(settings),
    sayBuild(settings),
    sayColouring(look),
    sayAge(look, getDressAge(getPerson(items, settings))),
    ...sayTones(look),
    ...sayRules(look),
    look.liked &&
      `Pictures of looks they like show: ${quoteUntrustedText('liked', sayTaste(look.liked))}`,
    look.board &&
      `The board they save looks on shows: ${quoteUntrustedText('board', sayTaste(look.board))}`,
    look.note &&
      `In their own words: ${quoteUntrustedText('note', removeSpecialCharacters(look.note, 400))}`,
    sayOccasions(store.getWearLog(Date.now() - 90 * DAY)),
    sayWardrobe(items),
  ]
    .filter(Boolean)
    .join('\n');
}

/* ---------- the person ---------- */
const DEPARTMENTS: Record<Settings['dept'], string> = {
  any: 'no preference',
  men: "men's",
  women: "women's",
};
const sayDepartment = ({ dept: department }: Settings) => `Department: ${DEPARTMENTS[department]}.`;

function sayMeasurements({ body }: Settings): string {
  const measurements: [string, number | undefined][] = [
    ['height', body.height],
    ['chest', body.chest],
    ['waist', body.waist],
    ['hips', body.hip],
    ['shoulders', body.shoulder],
    ['inside leg', body.inseam],
  ];
  const known = measurements.flatMap(([name, length]) =>
    length ? [`${name} ${Math.round(length)} cm`] : [],
  );
  return known.length ? `Measurements: ${known.join(', ')}.` : '';
}
function sayBuild(settings: Settings): string {
  const { tall, build } = getBodyShape(settings);
  const known = [tall, build].filter(Boolean);
  return known.length ? `Build: ${known.join(', ')}.` : '';
}

const nameOf = (colour: string, names: [string, string][]) =>
  getNearestTone(colour, names, ([, hex]) => hex)[0].toLowerCase();
function sayHair({ bald, hair }: Look) {
  if (bald) {
    return 'no hair';
  }
  return hair && `${nameOf(hair, HAIRS)} hair ${hair}`;
}
function sayColouring(look: Look): string {
  const { skin, eyes } = look;
  const contrast = getContrast(look);
  const known = [
    skin && `${getSkinDepth(skin)} skin ${skin}`,
    sayHair(look),
    eyes && `${nameOf(eyes, EYES)} eyes ${eyes}`,
  ].filter(Boolean);
  if (!known.length) {
    return '';
  }
  const parts = [...known, ...(contrast ? [`${contrast} contrast`] : [])];
  return `Colouring, measured in a photo or picked: ${parts.join(', ')}.`;
}

const SEEMS: Partial<Record<NonNullable<Look['seems']>, string>> = {
  younger: ', looks younger',
  older: ', looks older',
};
function sayAge({ born, seems }: Look, dressFor?: number): string {
  if (!born) {
    return '';
  }
  const age = new Date().getFullYear() - born;
  const advice = dressFor ? `. Dress for about ${Math.round(dressFor)}` : '';
  return `Age: ${age}${(seems && SEEMS[seems]) ?? ''}${advice}.`;
}

/* ---------- what they like ---------- */
const CLEAR_OPINION = 0.25;
function sayTones({ tones }: Look): string[] {
  const opinions = Object.entries(tones ?? {}) as [keyof typeof TONES, number][];
  const getNames = (isMeant: (opinion: number) => boolean) =>
    opinions
      .filter(([, opinion]) => isMeant(opinion))
      .map(([tone]) => TONES[tone].name.toLowerCase())
      .join(', ');
  const liked = getNames(opinion => opinion > CLEAR_OPINION);
  const disliked = getNames(opinion => opinion < -CLEAR_OPINION);
  return [
    liked && `Preferred next to the face: ${liked}.`,
    disliked && `Not liked next to the face: ${disliked}.`,
  ].filter(line => !!line) as string[];
}
const sayTaste = ({ words, onYou }: LikedLooks) =>
  removeSpecialCharacters([words, ...onYou].join('. '), 700);
function sayRules({ rules = [] }: Look): string[] {
  const getNames = (say: 'never' | 'love') =>
    rules
      .filter(rule => rule.say === say)
      .map(getRuleName)
      .join(', ')
      .toLowerCase();
  const never = getNames('never');
  const love = getNames('love');
  return [never && `Will not wear: ${never}.`, love && `Wants more of: ${love}.`];
}

/* ---------- what they wear ---------- */
function sayOccasions(log: WearLog[]): string {
  const timesBy = new Map<Occasion, number>();
  for (const { occ: occasion } of log) {
    timesBy.set(occasion, (timesBy.get(occasion) ?? 0) + 1);
  }
  if (!timesBy.size) {
    return '';
  }
  const mostOften = [...timesBy].sort(([, one], [, other]) => other - one);
  return `Dressed for lately: ${mostOften.map(([occasion, times]) => `${occasion} ${times}`).join(', ')}.`;
}
function sayWardrobe(items: Item[]): string {
  const mostWorn = items
    .filter(item => !item.home && getSlot(item) !== 'base')
    .sort((one, other) => (other.total || 0) - (one.total || 0))
    .slice(0, 120);
  return `Wardrobe, most worn first:\n${quoteUntrustedText('wardrobe', mostWorn.map(sayItem).join('\n'))}`;
}
function sayItem(item: Item): string {
  const colour = removeSpecialCharacters(item.colour, 30) || TONES[getTone(item.hex)].name;
  const facts = [
    getKindName(item),
    `${colour.toLowerCase()} ${item.hex}`,
    item.pattern !== 'plain' && item.pattern,
    item.texture,
    getCut(item),
    `worn ${item.total || 0} times`,
  ];
  return `- ${facts.filter(Boolean).join(', ')}`;
}
