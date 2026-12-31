import type { Occasion } from '../types.ts';

export type Event = 'sport' | 'formal' | 'date' | 'evening' | 'work' | 'day';

export const EVENTS: [Event, Occasion, RegExp][] = [
  [
    'sport',
    'sporty',
    /\b(gym|run|running|sport|hike|hiking|climb|training|workout|football|tennis|padel|yoga|cycling|swim|ski)/i,
  ],
  [
    'formal',
    'smart',
    /\b(wedding|smart(?![\s-]?casual)|formal|funeral|ceremony|gala|black tie|graduation)/i,
  ],
  ['date', 'smartcasual', /\b(date|girlfriend|boyfriend|anniversar|valentine|wife|husband)/i],
  [
    'evening',
    'smartcasual',
    /\b(dinner|restaurant|theatre|theater|gallery|party|drinks|birthday|opera|bar\b)/i,
  ],
  [
    'work',
    'smartcasual',
    /\b(work|office|meeting|client|interview|present|conference|standup|onsite)/i,
  ],
  [
    'day',
    'casual',
    /\b(every|casual|errand|coffee|walk|shopping|nothing|relax|pub|cinema|friends?|brunch|lunch|market|park|travel|flight|train to)/i,
  ],
];

const NAMED: [Occasion, RegExp][] = [
  ['smartcasual', /\b(smart|business)[\s-]?casual\b/i],
  ['street', /\b(street(?:wear| style)?|skat(?:e|ing)|hip.?hop|festival|gig|concert|rave)\b/i],
  ['sporty', /\bsporty\b/i],
];

export const findEvent = (text: string): Event | null =>
  EVENTS.find(([, , words]) => words.test(text))?.[0] ?? null;

export const findStyle = (text: string): Occasion | null =>
  NAMED.find(([, words]) => words.test(text))?.[0] ??
  EVENTS.find(([, , words]) => words.test(text))?.[1] ??
  null;

const getWordsFor = (requested: Occasion) =>
  new RegExp(
    [
      ...NAMED.filter(([style]) => style === requested).map(([, words]) => words.source),
      ...EVENTS.filter(([, style]) => style === requested).map(([, , words]) => words.source),
    ].join('|'),
    'i',
  );

export const OCCASION_INFO: Record<
  Occasion,
  { label: string; f: number; tol: number; words: RegExp }
> = {
  casual: { label: 'Casual', f: 2.5, tol: 0.8, words: getWordsFor('casual') },
  street: { label: 'Street', f: 2, tol: 0.9, words: getWordsFor('street') },
  smartcasual: { label: 'Smart casual', f: 3.4, tol: 0.6, words: getWordsFor('smartcasual') },
  smart: { label: 'Smart', f: 4.2, tol: 0.5, words: getWordsFor('smart') },
  sporty: { label: 'Sporty', f: 1.1, tol: 0.6, words: getWordsFor('sporty') },
};

export const OCCASIONS = Object.keys(OCCASION_INFO) as Occasion[];

const OLD_OCCASIONS: Record<string, Occasion> = {
  everyday: 'casual',
  work: 'smartcasual',
  date: 'smartcasual',
  dinner: 'smartcasual',
  active: 'sporty',
};

export function toStyle(value: unknown): Occasion {
  if (typeof value !== 'string') {
    return 'casual';
  }
  if (Object.hasOwn(OLD_OCCASIONS, value)) {
    return OLD_OCCASIONS[value];
  }

  return Object.hasOwn(OCCASION_INFO, value) ? (value as Occasion) : 'casual';
}
