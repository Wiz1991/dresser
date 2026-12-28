import { getTone } from '../stylist/tones.ts';
import type { GarmentType, Item } from '../types.ts';
import { getHsl } from './colour.ts';
import {
  getPlainWords,
  isOneOf,
  isWeak,
  KIND_WORDS,
  type Kinds,
  matchesPatternOrCloth,
  mentionsKind,
  padWords,
  TONE_WORDS,
} from './garment-words.ts';
import { describeLook } from './names.ts';

function isAlmost(one: string, other: string) {
  if (one.length < 5 || Math.abs(one.length - other.length) > 1) {
    return false;
  }

  let inOne = 0;
  let inOther = 0;
  let mistakes = 0;

  while (inOne < one.length && inOther < other.length) {
    if (one[inOne] === other[inOther]) {
      inOne++;
      inOther++;
      continue;
    }

    mistakes++;

    if (mistakes > 1) {
      return false;
    }
    if (one.length >= other.length) {
      inOne++;
    }
    if (other.length >= one.length) {
      inOther++;
    }
  }

  return mistakes + (one.length - inOne) + (other.length - inOther) <= 1;
}

const getSingular = (word: string) => word.replace(/s$/, '');

const getLabelTexts = (item: Item): [string, number][] => {
  const labels = item.labels ?? {};
  const join = (words: string[] = []) => words.join(' ');

  return [
    [join(item.calls), 1],
    [join(labels.says?.map(print => print.text)), 1],
    [join(labels.logos), 1],
    [join(labels.shows), 0.95],
    [join(labels.shade), 0.95],
    [join(labels.kinds), 0.95],
    [join(labels.details), 0.9],
    [join(labels.surface), 0.85],
    [join(labels.wear), 0.85],
  ];
};

const getTextsAbout = (item: Item): [string | undefined, number][] => [
  [item.brand, 1],
  ...getLabelTexts(item),
  [item.name, 1],
  [(item.tags ?? []).join(' '), 1],
  [describeLook(item), 0.95],
  [item.notes, 0.9],
  [item.colour, 0.9],
  [(item.comp ?? []).map(part => part.fibre).join(' '), 0.8],
  [item.store, 0.7],
];

const known = new WeakMap<Item, { words: string[]; weight: number }[]>();

function getWordsAbout(item: Item) {
  let all = known.get(item);

  if (!all) {
    all = getTextsAbout(item).map(([text, weight]) => ({
      words: getPlainWords(text ?? ''),
      weight,
    }));

    known.set(item, all);
  }

  return all;
}

function getWordFit(word: string, item: Item): number {
  if (matchesPatternOrCloth(word, item)) {
    return 0.9;
  }

  const requested = getSingular(word);
  const isIt = (other: string) =>
    getSingular(other) === requested || (requested.length > 3 && other.startsWith(requested));
  let best = 0;

  for (const { words, weight } of getWordsAbout(item)) {
    if (weight <= best) {
      continue;
    }

    if (words.some(isIt)) {
      best = weight;
    } else if (
      weight * 0.8 > best &&
      words.some(other => isAlmost(getSingular(other), requested))
    ) {
      best = weight * 0.8;
    }
  }

  if (best || requested.length <= 4) {
    return best;
  }

  return getWordsAbout(item).some(({ words }) => words.join('').includes(requested)) ? 0.7 : 0;
}

const isCalled = (item: Item, said: string[]) =>
  (item.calls ?? []).some(call => {
    const words = getPlainWords(call);
    return words.some(word => !mentionsKind(word)) && words.every(word => said.includes(word));
  });

interface Match {
  item: Item;
  score: number;
}

interface Found {
  hits: Match[];
  sure: boolean;
  missed: string[];
}

interface Query {
  said: string[];
  kind?: { says: Kinds; oftenMeans: GarmentType[] };
  tones: string[];
  isDark: boolean;
  isLight: boolean;
  others: string[];
  telling: string[];
}

const isTone = (word: string) => Object.hasOwn(TONE_WORDS, word);

function getWantedIn(words: string): Query {
  let rest = padWords(words);
  let kind: Query['kind'];

  for (const [known, says, oftenMeans = []] of KIND_WORDS) {
    rest = rest.replace(new RegExp(` (?:${known.source})(?= )`, 'g'), () => {
      kind ??= { says, oftenMeans };
      return ' ';
    });
  }

  const left = rest.trim().split(' ').filter(Boolean);
  const others = left.filter(word => !isTone(word) && word !== 'dark' && word !== 'light');

  return {
    said: getPlainWords(words),
    kind,
    tones: left.filter(isTone),
    isDark: left.includes('dark'),
    isLight: left.includes('light'),
    others,
    telling: others.filter(word => !isWeak(word)),
  };
}

const CLEARLY = 0.85;
const LEAST = 0.4;
const SURE = 0.75;
const NEARLY_AS_GOOD = 0.12;
const MOST_HITS = 12;

class Tally {
  got = 0;
  most = 0;

  add(weight: number, fit: number) {
    this.got += weight * fit;
    this.most += weight;
  }

  get score() {
    return this.most ? this.got / this.most : 0;
  }
}

function getToneFit(word: string, item: Item) {
  const [says, maybe] = TONE_WORDS[word];
  const written = getPlainWords(item.colour);
  if (written.includes(word)) {
    return 1;
  }

  const tone = getTone(item.hex);
  if (written.some(part => part.split('-').includes(word)) || says.includes(tone)) {
    return 0.95;
  }

  return maybe.includes(tone) ? 0.5 : 0;
}

function addShade(tally: Tally, item: Item, { isDark, isLight, tones }: Query) {
  if (!isDark && !isLight) {
    return;
  }

  const { l } = getHsl(item.hex);
  const fits = isDark ? l < 0.42 : l > 0.6;
  tally.add(tones.length ? 0.6 : 1.5, Number(fits));
}

function getTallyFor(
  item: Item,
  requested: Query,
  isLoose: boolean,
  isHome?: boolean,
): (Match & { met: string[] }) | null {
  const tally = new Tally();
  const met: string[] = [];

  if (requested.kind) {
    const { says, oftenMeans } = requested.kind;

    if (isOneOf(says, item.type)) {
      tally.add(3, 1);
    } else if (oftenMeans.includes(item.type)) {
      tally.add(3, isLoose ? 0.95 : 0.55);
    } else {
      return null;
    }
  }

  addShade(tally, item, requested);

  for (const word of requested.tones) {
    const fit = getToneFit(word, item);
    tally.add(2, fit);

    if (fit) {
      met.push(word);
    }
  }

  for (const word of requested.others) {
    const fit = getWordFit(word, item);
    if (fit) {
      met.push(word);
    }
    if (fit || !isWeak(word)) {
      tally.add(isWeak(word) ? 0.5 : 1.5, fit);
    }
  }

  if (isHome !== undefined) {
    tally.add(0.8, Number(isHome));
  }

  return { item, score: tally.score, met };
}

const isSameThing = (one: Item, other: Item) =>
  one.type === other.type &&
  one.name === other.name &&
  one.colour === other.colour &&
  one.brand === other.brand &&
  one.size === other.size &&
  (one.look ?? '') === (other.look ?? '');

const getUsage = (item: Item) => (item.status === 'away' ? -1e4 : 0) + (item.total || 0);

export function findItems(words: string, items: Item[], { home }: { home?: string[] } = {}): Found {
  const requested = getWantedIn(words);
  const { said, kind, tones, telling } = requested;
  if (!kind && !tones.length && !telling.length) {
    return { hits: [], sure: false, missed: [] };
  }

  const called = new Set(items.filter(item => isCalled(item, said)));
  const explains = (item: Item) =>
    called.has(item) ||
    (telling.length > 0 && telling.every(word => getWordFit(word, item) >= CLEARLY));
  const hasExactFit = !!kind && items.some(item => isOneOf(kind.says, item.type) && explains(item));

  const possible: Match[] = [];
  const met = new Set<string>();

  for (const item of items) {
    if (called.has(item)) {
      possible.push({ item, score: 1 });
      [...telling, ...tones].forEach(word => met.add(word));
      continue;
    }

    const isHome = home && (!!item.home || home.includes(item.id));
    const fit = getTallyFor(item, requested, !hasExactFit && explains(item), isHome);
    fit?.met.forEach(word => met.add(word));

    if (fit && fit.score >= LEAST) {
      possible.push({ item, score: fit.score });
    }
  }

  lowerUnexplained(possible, explains);

  possible.sort(
    (one, other) => other.score - one.score || getUsage(other.item) - getUsage(one.item),
  );

  const best = possible[0]?.score ?? 0;
  const hits = possible.filter(hit => hit.score >= best - NEARLY_AS_GOOD);
  const missed = [...telling, ...tones].filter(word => !met.has(word));
  const isOneThing = hits.every(hit => isSameThing(hit.item, hits[0].item));

  return {
    hits: hits.slice(0, MOST_HITS),
    sure: best >= SURE && !missed.length && isOneThing,
    missed,
  };
}

function lowerUnexplained(hits: Match[], explains: (item: Item) => boolean) {
  const unexplained = hits.filter(hit => !explains(hit.item));

  if (unexplained.length < hits.length) {
    for (const hit of unexplained) {
      hit.score -= 0.3;
    }
  }
}
