import type { Body } from '../../../../domain/types.ts';
import { BODY_PARTS, type BodyKey } from '../../lib/figure/body-guide.ts';
import { type Unit } from '../../lib/figure/units.ts';

export type BodyChanges = Partial<Record<BodyKey, number | null>>;

const CM_PER_INCH = 2.54;

export const BODY_RANGES: Record<BodyKey, [least: number, most: number]> = {
  height: [135, 220],
  chest: [70, 160],
  waist: [52, 165],
  hip: [70, 170],
  shoulder: [32, 62],
  arm: [46, 82],
  inseam: [58, 105],
};

const isPossible = (part: BodyKey, length: number) => {
  const [least, most] = BODY_RANGES[part];
  return length >= least && length <= most;
};

const roundToMillimetre = (length: number) => Math.round(length * 10) / 10;

export function applyChanges(saved: Body, changes: BodyChanges): Body {
  const body: Body = { ...saved };

  for (const [name, length] of Object.entries(changes)) {
    const part = name as BodyKey;

    if (length === null) {
      delete body[part];
    } else {
      body[part] = length;
    }
  }

  return body;
}

export const listImpossibleParts = (body: Body): BodyKey[] =>
  BODY_PARTS.map(([part]) => part).filter(part => {
    const length = body[part];
    return length !== undefined && !isPossible(part, length);
  });

export const looksLikeInches = (body: Body, impossible: BodyKey[]) =>
  impossible.filter(part => isPossible(part, body[part]! * CM_PER_INCH)).length > 1;

export const convertFromInches = (body: Body, parts: BodyKey[]): BodyChanges =>
  Object.fromEntries(parts.map(part => [part, Math.round(body[part]! * 25.4) / 10]));

export function toShownLength(centimetres: number | undefined, unit: Unit) {
  if (centimetres === undefined) {
    return undefined;
  }

  return unit === 'in'
    ? Math.round((centimetres / CM_PER_INCH) * 4) / 4
    : roundToMillimetre(centimetres);
}

export function describeRange(part: BodyKey, unit: Unit) {
  const [least, most] = BODY_RANGES[part].map(length => toShownLength(length, unit));
  return `Between ${least} and ${most} ${unit}`;
}

export const toCentimetres = (length: number, unit: Unit) =>
  roundToMillimetre(unit === 'in' ? length * CM_PER_INCH : length);
