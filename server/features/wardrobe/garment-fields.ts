// The fields of a garment that a request may set, and a garment with nothing filled in.

import { z } from 'zod';
import { createItem } from '../../../domain/clothes/item-from.ts';
import { isTracked, NOT_KEPT } from '../../../domain/clothes/kinds.ts';
import { CARE_RULE_NAMES } from '../../../domain/laundry/care-rules.ts';
import type { Item } from '../../../domain/types.ts';
import { createId } from '../../database/store/id.ts';
import {
  centimetres,
  currencyCode,
  GARMENT_TYPES,
  hexColour,
  number,
  occasion,
  pattern,
  textField,
} from './input.ts';

const webAddress = z
  .string()
  .url()
  .refine(address => /^https?:/.test(address))
  .or(z.literal(''));
const pictureId = z.string().regex(/^m[\w-]{6,40}$/);
const texture = z.enum([
  'jersey',
  'rib',
  'cable',
  'waffle',
  'cord',
  'twill',
  'denim',
  'oxford',
  'knit',
  'melange',
  'fleece',
  'leather',
  'satin',
  'linen',
]);
const measurements = z
  .object({
    chest: centimetres,
    shoulder: centimetres,
    length: centimetres,
    sleeve: centimetres,
    waist: centimetres,
    hip: centimetres,
    rise: centimetres,
    inseam: centimetres,
    hem: centimetres,
  })
  .partial();
const material = z.object({ fibre: textField(40).min(1), pct: number.min(0).max(100) });
const care = z.object({
  wash: z.enum(['machine', 'wool', 'hand', 'dryclean', 'wipe']),
  temp: number.min(0).max(95).optional(),
  mild: z.boolean().optional(),
  tumble: z.boolean().optional(),
  heat: z.union([z.literal(1), z.literal(2)]).optional(),
  iron: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  bleach: z.boolean(),
});
const photos = z
  .object({
    front: pictureId,
    back: pictureId,
    texture: pictureId,
    label: pictureId,
    labelMore: z.array(pictureId).max(5),
    more: z.array(pictureId).max(12),
    cut: pictureId,
    flat: pictureId.nullable(),
    shop: pictureId,
    shown: z.enum(['flat', 'cut', 'shop', 'front']),
  })
  .partial();
/** Where each fact about the garment came from. */
const sources = z.partialRecord(
  z.enum([
    'name',
    'brand',
    'type',
    'colour',
    'comp',
    'care',
    'careRules',
    'origin',
    'size',
    'price',
    'fit',
    'code',
    'look',
    'styles',
  ]),
  z.enum(['label', 'shop', 'order', 'receipt', 'photo', 'you', 'guess']),
);

export const itemPatch = z
  .object({
    type: z.enum(GARMENT_TYPES, {
      error: issue => (isTracked({ type: String(issue.input) }) ? undefined : NOT_KEPT),
    }),
    name: textField(120),
    brand: textField(60),
    colour: textField(60),
    hex: hexColour,
    pattern,
    texture,
    size: textField(40),
    comp: z.array(material).max(12),
    care: care.nullable(),
    careRules: z.array(z.enum(CARE_RULE_NAMES)).max(CARE_RULE_NAMES.length).nullable(),
    origin: textField(60).nullable(),
    fit: measurements.nullable(),
    code: textField(60),
    price: number.min(0).max(1e6).nullable(),
    currency: currencyCode,
    store: textField(80),
    url: webAddress,
    bought: number.nullable(),
    f: number.min(1).max(5).nullable(),
    warm: number.min(0).max(3).nullable(),
    after: z.enum(['laundry', 'worn', 'wardrobe']).nullable(),
    rain: z.boolean(),
    home: z.boolean(),
    sport: z.boolean(),
    tags: z.array(textField(40).min(1)).max(30),
    look: textField(300).nullable(),
    calls: z.array(textField(60).min(1)).max(12).nullable(),
    styles: z.array(occasion).max(5).nullable(),
    notes: textField(2000),
    status: z.enum(['ready', 'basket', 'away', 'repair']),
    wears: z.number().int().min(0).max(999),
    photos,
    src: sources,
  })
  .partial();
export type ItemPatch = z.infer<typeof itemPatch>;

export const optionalField = (now = Date.now()): Item => createItem({ id: createId('i') }, now);
