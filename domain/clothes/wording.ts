import type { Language } from '../languages.ts';
import type { Item, Worded } from '../types.ts';

export const WORDED = ['name', 'colour'] as const;
type WordedFact = (typeof WORDED)[number];

const getWording = (item: Partial<Item>, fact: WordedFact): Worded | undefined => {
  const wording = item.words?.[fact];
  return wording && wording.to === item[fact] ? wording : undefined;
};

export const getOriginalWording = (item: Partial<Item>, fact: WordedFact) =>
  getWording(item, fact)?.from ?? item[fact];

export function needsWording(item: Partial<Item>, fact: WordedFact, language: Language): boolean {
  const source = item.src?.[fact];

  if (!item[fact] || item.sample) {
    return false;
  }

  const wording = getWording(item, fact);
  if (wording) {
    return wording.lang !== language;
  }

  return !!source && source !== 'you' && !(source === 'photo' && language === 'en');
}

export const applyWording = <Some extends Partial<Item>>(
  item: Some,
  fact: WordedFact,
  to: string,
  lang: Language,
): Some => ({
  ...item,
  [fact]: to,
  words: { ...item.words, [fact]: { from: getOriginalWording(item, fact)!, to, lang } },
});
