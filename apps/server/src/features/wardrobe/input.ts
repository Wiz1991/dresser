import { TYPES } from '@komoda/domain/clothes/kinds.ts';
import { OCCASIONS, toStyle } from '@komoda/domain/clothes/occasions.ts';
import type { Occasion, ZoneChange } from '@komoda/domain/types.ts';
import { findCurrency } from '@komoda/domain/words/price-words.ts';
import { z } from 'zod';

export type ById = { Params: { id: string } };

export const occasion = z.preprocess(
  value => (typeof value === 'string' ? toStyle(value) : value),
  z.enum(OCCASIONS as [Occasion, ...Occasion[]]),
);

export const textField = (longest: number) => z.string().trim().max(longest);
export const number = z.number().finite();
export const centimetres = number.min(1).max(300);
export const hexColour = z.string().regex(/^#[0-9a-f]{6}$/i);

export const currencyCode = z.preprocess(
  value => (typeof value === 'string' ? (findCurrency(value) ?? value) : value),
  z.string().regex(/^[A-Z]{3}$/),
);

export const pattern = z.enum(['plain', 'stripe', 'check', 'print', 'colourblock']);
export const GARMENT_TYPES = Object.keys(TYPES) as [keyof typeof TYPES];
export const MOST_PIECES = 5000;
export const itemIds = (most: number) => z.array(z.string()).max(most);

export const MOST_ZONES = 200;

function isTimeZone(name: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

export const timeZone = z.string().max(60).refine(isTimeZone, 'This time zone isn’t known.');

const getOneName = (zone: string) =>
  new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;

export function addZone(zones: ZoneChange[], zone: string, from: number): ZoneChange[] {
  const last = zones.at(-1);
  if (last && getOneName(last.zone) === getOneName(zone)) {
    return zones;
  }

  return [...zones, { zone, from }].slice(-MOST_ZONES);
}
