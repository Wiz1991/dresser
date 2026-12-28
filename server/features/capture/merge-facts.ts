// Facts about one garment from several sources: which one is believed, and what the person typed.
import { z } from 'zod';
import type { Item, ItemPhotos, Source } from '../../../domain/types.ts';
import { itemPatch } from '../wardrobe/garment-fields.ts';

export const SHOTS = ['front', 'back', 'texture', 'label'] as const;
/** Who is believed over whom. A better source is never overwritten by a worse one. */
const RANK: Source[] = ['you', 'label', 'shop', 'order', 'receipt', 'photo', 'guess'];
export const FACTS = [
  'type',
  'name',
  'brand',
  'colour',
  'comp',
  'care',
  'careRules',
  'origin',
  'size',
  'price',
  'fit',
  'code',
] as const;
/** What comes along with a fact, because on its own it would no longer be true. */
const WITH: Partial<Record<(typeof FACTS)[number], (keyof Item)[]>> = {
  colour: ['hex', 'pattern'],
  price: ['currency', 'store'],
  type: ['texture'],
};
export const hasValue = (value: unknown) =>
  value !== undefined &&
  value !== null &&
  value !== '' &&
  !(Array.isArray(value) && !value.length) &&
  !(typeof value === 'object' && !Array.isArray(value) && !Object.keys(value as object).length);

/** Adds facts to what is known. A value nobody remembers the source of counts as the person's own. */
export function mergeFacts<T extends Partial<Item>>(had: T, add: Partial<Item>): T {
  const out: any = { ...had, src: { ...had.src } };
  const rank = (source: Source | undefined, or: Source) => RANK.indexOf(source ?? or);
  const taken = new Set<string>([
    'photos',
    'src',
    'id',
    'status',
    'wears',
    'total',
    'last',
    'washAt',
    'load',
    'swing',
    'created',
    'updated',
    'sample',
    'art',
  ]);
  for (const k of FACTS) {
    for (const x of [k, ...(WITH[k] ?? [])]) {
      taken.add(x);
    }
    if (
      !hasValue(add[k]) ||
      (hasValue(had[k]) && rank(add.src?.[k], 'guess') >= rank(had.src?.[k], 'you'))
    ) {
      continue;
    }
    out[k] = add[k];
    out.src[k] = add.src?.[k] ?? 'guess';
    for (const x of WITH[k] ?? []) {
      if (hasValue(add[x])) {
        out[x] = add[x];
      }
    }
  }
  for (const k of Object.keys(add) as (keyof Item)[]) {
    if (k === 'tags') {
      out.tags = [...new Set([...(had.tags ?? []), ...(add.tags ?? [])])].slice(0, 30);
    } else if (!taken.has(k) && hasValue(add[k]) && !hasValue(had[k])) {
      out[k] = add[k];
    }
  }
  // a second picture of the same side is kept next to the first
  const p: ItemPhotos = { ...had.photos };
  const itemPhotos = add.photos ?? {};
  const more = [...(p.more ?? []), ...(itemPhotos.more ?? [])];
  const own = !!p.front;
  for (const k of SHOTS) {
    if (itemPhotos[k]) {
      if (!p[k]) {
        p[k] = itemPhotos[k];
      } else if (p[k] !== itemPhotos[k] && k !== 'label') {
        more.push(itemPhotos[k]!);
      }
    }
  }
  if (itemPhotos.cut && !p.cut && (!own || !itemPhotos.front || p.front === itemPhotos.front)) {
    p.cut = itemPhotos.cut;
    if (itemPhotos.shown && !p.shown) {
      p.shown = itemPhotos.shown;
    }
  }
  if (itemPhotos.shop && !p.shop) {
    p.shop = itemPhotos.shop;
    if (itemPhotos.worn) {
      p.worn = itemPhotos.worn;
    }
    if (itemPhotos.flat && !p.flat && !own && !p.cut) {
      p.flat = itemPhotos.flat;
    }
  }
  // the parts of a label stay together
  const pages = new Set([
    p.label,
    ...(p.labelMore ?? []),
    itemPhotos.label,
    ...(itemPhotos.labelMore ?? []),
  ]);
  const others = [...pages].filter(page => !!page && page !== p.label) as string[];
  if (others.length) {
    p.labelMore = others.slice(0, 5);
  }
  if (more.length) {
    p.more = [...new Set(more)].slice(0, 12);
  }
  out.photos = p;
  return out;
}
/** What the person typed: an empty value takes the old one away, and a fact without a source is theirs. */
export function applyEdits<T extends Partial<Item>>(had: T, body: unknown): T {
  const b = z.record(z.string(), z.unknown()).parse(body ?? {});
  const gone = Object.keys(b).filter(key => b[key] === null);
  const p = itemPatch.parse(
    Object.fromEntries(Object.entries(b).filter(([, value]) => value !== null)),
  );
  const src: Item['src'] = { ...had.src, ...p.src };
  for (const k of FACTS) {
    if (p[k] !== undefined && !p.src?.[k]) {
      src[k] = 'you';
    }
  }
  const out: any = { ...had, ...p, src, photos: { ...had.photos, ...p.photos } };
  for (const key of gone) {
    delete out[key];
    delete out.src[key];
  }
  if (out.photos.flat === null) {
    delete out.photos.flat;
  }
  return out;
}
