import type { Body, BodyChart, GarmentFit, GarmentType, Item } from '../types.ts';
import { isStretchy } from './cloth.ts';
import { getSlot } from './kinds.ts';

type Band = [tight: number, from: number, to: number, loose: number];
type Verdict = 'tight' | 'snug' | 'good' | 'roomy' | 'loose';

export interface FitRow {
  part: string;
  diff: number;
  k: Verdict;
  band: Band;
  text: string;
  fix: string;
}

const CHEST: Partial<Record<GarmentType, Band>> = {
  tee: [2, 6, 16, 24],
  polo: [2, 6, 16, 24],
  shirt: [4, 8, 18, 26],
  roll: [-4, 0, 10, 18],
  knit: [2, 6, 18, 28],
  cardigan: [2, 6, 18, 28],
  hoodie: [8, 14, 26, 34],
  overshirt: [8, 12, 24, 32],
  blazer: [6, 9, 15, 20],
  gilet: [6, 10, 22, 30],
  coat: [10, 16, 28, 36],
  jacket: [10, 14, 28, 36],
  shell: [10, 16, 30, 40],
  dress: [0, 4, 12, 20],
  jumpsuit: [2, 6, 16, 24],
};

const HAS_ROOMY_SHOULDERS: GarmentType[] = ['hoodie', 'tee', 'coat'];

const WIDTH_WORDS: Record<Verdict, string> = {
  tight: 'Too tight',
  snug: 'Snug',
  good: 'Good',
  roomy: 'Relaxed',
  loose: 'Too wide',
};

const LENGTH_WORDS: Record<Verdict, string> = {
  tight: 'Too short',
  snug: 'Slightly short',
  good: 'Good',
  roomy: 'Slightly long',
  loose: 'Too long',
};

const SHOULDER_WORDS: Record<Verdict, string> = {
  tight: 'Too narrow',
  snug: 'Slightly narrow',
  good: 'Good',
  roomy: 'Dropped',
  loose: 'Too wide',
};

function getVerdict(difference: number, [tight, from, to, loose]: Band): Verdict {
  if (difference < tight) {
    return 'tight';
  }
  if (difference < from) {
    return 'snug';
  }
  if (difference <= to) {
    return 'good';
  }

  return difference <= loose ? 'roomy' : 'loose';
}

function getRow(
  part: string,
  difference: number,
  band: Band,
  words: Record<Verdict, string>,
  fixes: Partial<Record<Verdict, string>>,
): FitRow {
  const verdict = getVerdict(difference, band);

  return {
    part,
    diff: Math.round(difference * 10) / 10,
    k: verdict,
    band,
    text: words[verdict],
    fix: verdict === 'good' ? '' : (fixes[verdict] ?? ''),
  };
}

type Measured = Pick<Item, 'type' | 'fit'> & { comp?: Item['comp'] };

interface Fitting {
  type: GarmentType;
  garment: GarmentFit;
  body: Body;
  isWholeBody: boolean;
  give: number;
}

const getStretchedWidth = ([tight, from, to, loose]: Band, give: number): Band => [
  tight - give,
  from - give,
  to,
  loose,
];

function getChestRow({ type, garment, body, give }: Fitting) {
  const band = CHEST[type];
  if (!garment.chest || !body.chest || !band) {
    return null;
  }

  return getRow(
    'Chest',
    garment.chest * 2 - body.chest,
    getStretchedWidth(band, give),
    WIDTH_WORDS,
    {
      tight: 'Size up',
      roomy: 'Can be taken in',
      loose: 'Size down',
    },
  );
}

function getShoulderRow({ type, garment, body }: Fitting) {
  if (!garment.shoulder || !body.shoulder) {
    return null;
  }

  const no = 'Not alterable';

  return getRow(
    'Shoulders',
    garment.shoulder - body.shoulder,
    [-2, -1, HAS_ROOMY_SHOULDERS.includes(type) ? 4 : 2, 6],
    SHOULDER_WORDS,
    { tight: no, snug: no, roomy: no, loose: no },
  );
}

function getSleeveRow({ garment, body }: Fitting) {
  const isLong = !!garment.sleeve && garment.sleeve > 40;
  if (!isLong || !body.arm || garment.sleeve! <= body.arm - 9) {
    return null;
  }

  const dropped = Math.max(
    0,
    ((garment.shoulder ?? body.shoulder ?? 0) - (body.shoulder ?? 0)) / 2,
  );

  return getRow('Sleeves', garment.sleeve! - body.arm + dropped, [-4, -1.5, 2, 4], LENGTH_WORDS, {
    roomy: 'Can be shortened',
    loose: 'Can be shortened',
    tight: 'Not alterable',
  });
}

function getWaistRow({ garment, body, isWholeBody, give }: Fitting) {
  if (!garment.waist || !body.waist) {
    return null;
  }

  const difference = garment.waist - body.waist;

  if (isWholeBody) {
    return getRow('Waist', difference, getStretchedWidth([0, 3, 14, 22], give), WIDTH_WORDS, {
      tight: 'Size up',
      roomy: 'Can be taken in',
      loose: 'Can be taken in',
    });
  }

  return getRow(
    'Waist',
    difference,
    getStretchedWidth([-2, 0, 3, 6], give),
    { ...WIDTH_WORDS, roomy: 'Needs a belt' },
    {
      tight: body.waist - garment.waist <= 2.5 ? 'Can be let out' : 'Size up',
      roomy: 'Can be taken in',
      loose: difference <= 6.8 ? 'Can be taken in' : 'Size down',
    },
  );
}

function getHipRow({ type, garment, body, isWholeBody, give }: Fitting) {
  if (!garment.hip || !body.hip) {
    return null;
  }

  return getRow(
    'Hips',
    garment.hip - body.hip,
    getStretchedWidth([-1, 2, 9, isWholeBody || type === 'skirt' ? 40 : 16], give),
    { ...WIDTH_WORDS, loose: 'Very wide' },
    { tight: 'Size up' },
  );
}

function getLegRow({ type, garment, body }: Fitting) {
  if (!garment.inseam || garment.inseam <= 40 || !body.inseam) {
    return null;
  }

  return getRow(
    'Leg',
    garment.inseam - body.inseam,
    type === 'leggings' ? [-18, -12, 2, 5] : [-5, -2, 2, 4],
    LENGTH_WORDS,
    { roomy: 'Can be hemmed', loose: 'Can be hemmed', tight: 'Can be let down up to 2.5 cm' },
  );
}

function giveOf(item: Measured) {
  if (item.type === 'leggings') {
    return 14;
  }

  return isStretchy(item) ? 3 : 0;
}

export function checkFit(item: Measured, body?: Body) {
  if (!item.fit || !body) {
    return null;
  }

  const fitting: Fitting = {
    type: item.type,
    garment: item.fit,
    body,
    isWholeBody: getSlot(item) === 'full',
    give: giveOf(item),
  };

  const rows = [getChestRow, getShoulderRow, getSleeveRow, getWaistRow, getHipRow, getLegRow]
    .map(rowFor => rowFor(fitting))
    .filter(row => row !== null);
  if (!rows.length) {
    return null;
  }

  const bad = rows.filter(row => row.k === 'tight' || row.k === 'loose');
  const isFixable = bad.every(row => /shorten|hem|can be taken in|can be let/i.test(row.fix));
  let verdict = 'Fits';

  if (bad.length) {
    verdict = isFixable ? 'Needs altering' : 'Does not fit';
  }

  return { rows, verdict, ok: !bad.length, fixable: !!bad.length && isFixable };
}

const CHART_PARTS = [
  ['chest', 'Chest'],
  ['waist', 'Waist'],
  ['hip', 'Hips'],
] as const;

const CHART_BAND: Band = [-1.5, -0.5, 0.5, 5];

function getOutsideRange(size: number, least: number, most: number) {
  if (size > most) {
    return most - size;
  }

  return size < least ? least - size : 0;
}

export function checkBodyChart(chart?: BodyChart, body?: Body) {
  const rows = CHART_PARTS.flatMap(([field, part]) => {
    const range = chart?.[field];
    const size = body?.[field];

    return range && size
      ? [getRow(part, getOutsideRange(size, ...range), CHART_BAND, WIDTH_WORDS, {})]
      : [];
  });
  if (!rows.length) {
    return null;
  }

  const ok = !rows.some(row => row.k === 'tight' || row.k === 'loose');
  return { rows, verdict: ok ? 'Fits' : 'Does not fit', ok, fixable: false };
}

const COMPARED: [keyof GarmentFit, string, number][] = [
  ['chest', 'Chest', 2],
  ['waist', 'Waist', 1],
  ['hip', 'Hips', 1],
  ['shoulder', 'Shoulders', 1],
  ['sleeve', 'Sleeves', 1],
  ['length', 'Length', 1],
  ['inseam', 'Leg', 1],
  ['rise', 'Rise', 1],
  ['hem', 'Hem', 2],
];

function getSizeOfDifference(difference: number) {
  const distance = Math.abs(difference);
  if (distance <= 2) {
    return 'same' as const;
  }

  return distance <= 5 ? ('noticeable' as const) : ('size' as const);
}

export function compareFit(item: Pick<Item, 'fit'>, reference?: Pick<Item, 'fit'>) {
  const [mine, theirs] = [item.fit, reference?.fit];
  if (!mine || !theirs) {
    return null;
  }

  const isAlike = (key: keyof GarmentFit) =>
    !['sleeve', 'inseam'].includes(key) || mine[key]! > 40 === theirs[key]! > 40;

  const rows = COMPARED.filter(([key]) => mine[key] && theirs[key] && isAlike(key)).map(
    ([key, part, times]) => {
      const difference = (mine[key]! - theirs[key]!) * times;
      return { part, d: Math.round(difference * 10) / 10, k: getSizeOfDifference(difference) };
    },
  );
  if (!rows.length) {
    return null;
  }

  let text = 'Same';

  if (rows.some(row => row.k === 'size')) {
    text = 'A size apart';
  } else if (rows.some(row => row.k === 'noticeable')) {
    text = 'Nearly the same';
  }

  return { rows, text };
}
