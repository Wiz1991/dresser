import type { Body, Settings } from '../../../../domain/types.ts';
import { type BodyKey } from '../../lib/figure/body-guide.ts';
import { type Unit } from '../../lib/figure/units.ts';
import { BODY_RANGES } from '../body/body-measures.ts';

export interface FitDraft {
  dept?: Settings['dept'];
  born?: number | null;
  body: Partial<Record<BodyKey, number | null>>;
  sizes: Record<string, string>;
}

export const TAPE_PARTS: BodyKey[] = ['chest', 'waist', 'hip', 'inseam'];
const CM_PER_INCH = 2.54;
const EARLIEST_BIRTH_YEAR = 1920;
const YOUNGEST_AGE = 13;

export function getLength(draft: FitDraft, saved: Body, part: BodyKey) {
  const typed = draft.body[part];
  return typed === undefined ? saved[part] : (typed ?? undefined);
}

export const getBirthYear = (draft: FitDraft, saved?: number) =>
  draft.born === undefined ? saved : (draft.born ?? undefined);

export function isLengthOdd(part: BodyKey, length?: number) {
  const [shortest, longest] = BODY_RANGES[part];
  return length !== undefined && (length < shortest || length > longest);
}

export const isBirthYearOdd = (year?: number) =>
  year !== undefined &&
  (year < EARLIEST_BIRTH_YEAR || year > new Date().getFullYear() - YOUNGEST_AGE);

export const describeBirthYears = () =>
  `Between ${EARLIEST_BIRTH_YEAR} and ${new Date().getFullYear() - YOUNGEST_AGE}`;

export const hasOddTape = (draft: FitDraft, { body }: Settings) =>
  TAPE_PARTS.some(part => isLengthOdd(part, getLength(draft, body, part)));

export const hasOddValue = (draft: FitDraft, settings: Settings) =>
  isBirthYearOdd(getBirthYear(draft, settings.look.born)) ||
  isLengthOdd('height', getLength(draft, settings.body, 'height')) ||
  hasOddTape(draft, settings);

export const toUnit = (length: number, unit: Unit) =>
  unit === 'in' ? Math.round((length / CM_PER_INCH) * 4) / 4 : Math.round(length * 10) / 10;

export const toCentimetres = (length: number, unit: Unit) =>
  Math.round(length * (unit === 'in' ? CM_PER_INCH : 1) * 10) / 10;

export const toExample = (centimetres: number, unit: Unit) =>
  String(Math.round(centimetres / (unit === 'in' ? CM_PER_INCH : 1)));

function mergeBody(saved: Body, typed: FitDraft['body']) {
  const body: Body = { ...saved };

  for (const [part, length] of Object.entries(typed) as [BodyKey, number | null][]) {
    if (length === null) {
      delete body[part];
    } else {
      body[part] = length;
    }
  }

  return body;
}

function mergeSizes(saved: Settings['sizes'], typed: FitDraft['sizes']) {
  const sizes = Object.entries({ ...saved, ...typed })
    .map(([kind, size]) => [kind, size.trim()])
    .filter(([, size]) => size);

  return Object.fromEntries(sizes) as Settings['sizes'];
}

export function buildFitPatch(draft: FitDraft, settings: Settings) {
  return {
    ...(Object.keys(draft.body).length && { body: mergeBody(settings.body, draft.body) }),
    ...(Object.keys(draft.sizes).length && { sizes: mergeSizes(settings.sizes, draft.sizes) }),
    ...(draft.born !== undefined && { look: { born: draft.born } }),
    ...(draft.dept && { dept: draft.dept }),
  };
}
