import type { BodyChart, BodyRange, GarmentFit } from '../../../domain/types.ts';

export type Field = keyof GarmentFit;
export type Unit = 'cm' | 'in';

const FIELD_NAMES: [Field | null, RegExp][] = [
  [
    null,
    /neck|collar|kragen|under ?-?(?:bust|band)|unterbrust|pod biustem|szyi|kołnierz|wzrost|stopy|dłoni|głowy|uda\b|thigh|oberschenkel|bicep|armhole|height|größe des|körpergröße|weight|knee|cup|foot|outseam|side length|strap/i,
  ],
  ['sleeve', /sleeve|ärmel|manche|manga|manica|\barm\b|rękaw/i],
  ['shoulder', /shoulder|schulter|épaule|carrure|hombro|spall|ramion|barków/i],
  [
    'inseam',
    /inseam|inside leg|inner leg|innenbein|schrittl|entrejambe|entrepierna|interno gamba|leg length|wewnętrzn\S* (?:część )?nogaw|nogawki wewn|krok/i,
  ],
  ['rise', /\brise\b|leibhöhe|fourche|\btiro\b|cavallo|\bstan\b/i],
  [
    'hem',
    /\bhem\b|leg opening|ankle|bottom width|saum|bas de jambe|\bbajo\b|fondo|szerokość nogawki/i,
  ],
  [
    'chest',
    /chest|bust|pit to pit|armpit|body width|half width|brust|oberweite|poitrine|pecho|torace|petto|klatk|piersi|biust|^\s*(?:width|breite|largeur|ancho)\b/i,
  ],
  ['waist', /waist|\bbund|taille|cintura|\bvita\b|\btali[iaę]|\bpasi?e?\b/i],
  ['hip', /\bhips?\b|seat|hüfte|gesäß|hanche|bassin|cadera|fianchi|biod(?:er|r)/i],
  ['length', /length|länge|longueur|\blargo\b|lunghezza|długość/i],
];

const LIMITS: Record<Field, [number, number]> = {
  chest: [35, 85],
  shoulder: [30, 70],
  length: [35, 150],
  sleeve: [10, 95],
  waist: [55, 150],
  hip: [70, 170],
  rise: [15, 45],
  inseam: [5, 100],
  hem: [8, 90],
};

export const getMeasureField = (label: string) =>
  FIELD_NAMES.find(([, words]) => words.test(label))?.[0] ?? null;

export const isMeasureLabel = (label: string) => FIELD_NAMES.some(([, words]) => words.test(label));

export const mentionsMeasure = (text: string) =>
  FIELD_NAMES.some(([field, words]) => field && words.test(text));

export const parseNumbers = (text: string) =>
  [
    ...text
      .replace(/(\d)\s?1\/2/g, '$1.5')
      .replace(/(\d)\s?1\/4/g, '$1.25')
      .replace(/(\d)\s?3\/4/g, '$1.75')
      .replace(/½/g, '.5')
      .replace(/¼/g, '.25')
      .replace(/¾/g, '.75')
      .matchAll(/\d{1,3}(?:[.,]\d{1,2})?/g),
  ].map(match => +match[0].replace(',', '.'));

export const isRange = (text: string) =>
  /\d\s?(?:-|–|—|to|bis|à|\/)\s?\d{2}/.test(text.replace(/\d\s?1\/[24]|3\/4/g, '1'));

export function getUnit(text: string): Unit | null {
  if (/\bcm\b|centimet|zentimeter/i.test(text)) {
    return 'cm';
  }

  return /\b(?:in|inch(?:es)?|zoll|pouces|pulgadas)\b\.?|\d\s?(?:"|”|″)/i.test(text) ? 'in' : null;
}

export function parseCentimetres(cell: string): number {
  const numbers = parseNumbers(cell);
  const hasBothUnits = /cm/i.test(cell) && /in|"|”|″/i.test(cell) && numbers.length > 1;
  if (!hasBothUnits) {
    return numbers[0];
  }

  const centimetres = cell.match(/([\d.,]+)\s*cm/i)?.[1] ?? '';
  return parseNumbers(centimetres)[0] ?? numbers[0];
}

const LONGEST_SLEEVE = 76;

export function toDresserMeasure(
  field: Field,
  label: string,
  value: number,
  unit: Unit,
  soFar: GarmentFit,
): number | null {
  let size = unit === 'in' ? value * 2.54 : value;
  const isFlat = /flat|half|across|pit to pit|1\/2|halb|demi|à plat|na płasko/i.test(label);
  const isRound = /circumference|around|full|umfang|tour|contorno|circonferenza|obw[óo]d/i.test(
    label,
  );
  if (field === 'chest' && (isRound || (!isFlat && size > 76))) {
    size /= 2;
  }
  if (field === 'hem' && (isRound || size > 60)) {
    size /= 2;
  }
  if (field === 'waist' && !isRound && (isFlat || size < 58)) {
    size *= 2;
  }
  if (field === 'hip' && !isRound && (isFlat || size < 76)) {
    size *= 2;
  }

  const isFromNeck = /cent(?:er|re) back|rückenmitte|milieu dos/i.test(label);
  if (field === 'sleeve' && soFar.shoulder && (isFromNeck || size > LONGEST_SLEEVE)) {
    size -= soFar.shoulder / 2;
  }

  const [least, most] = LIMITS[field];
  return size >= least && size <= most ? Math.round(size * 10) / 10 : null;
}

const BODY_LIMITS: Record<keyof BodyChart, BodyRange> = {
  chest: [60, 180],
  waist: [48, 180],
  hip: [65, 190],
};

const LARGEST_IN_INCHES = 60;

export function parseRange(cell: string): BodyRange | null {
  const inCentimetres = /([\d.,]+\s*(?:(?:-|–|—|to|bis|do)\s*[\d.,]+)?)\s*cm/i.exec(cell)?.[1];
  const [least, most] = parseNumbers(inCentimetres ?? cell);
  if (!least) {
    return null;
  }

  return isRange(inCentimetres ?? cell) && most >= least ? [least, most] : [least, least];
}

export function toBodyChart(
  ranges: { field: Field; range: BodyRange }[],
  unit: Unit | null,
): BodyChart {
  const isInInches = unit
    ? unit === 'in'
    : ranges.every(({ range: [, most] }) => most < LARGEST_IN_INCHES);

  const chart: BodyChart = {};

  for (const { field, range } of ranges) {
    if ((field !== 'chest' && field !== 'waist' && field !== 'hip') || chart[field]) {
      continue;
    }

    const [least, most] = range.map(
      value => Math.round((isInInches ? value * 2.54 : value) * 10) / 10,
    );

    const [lowest, highest] = BODY_LIMITS[field];

    if (least >= lowest && most <= highest) {
      chart[field] = [least, most];
    }
  }

  return chart;
}
