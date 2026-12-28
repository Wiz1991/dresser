// Changing the settings of a person.

import { z } from 'zod';
import { removeEmptyFields } from '../../../domain/day/patch.ts';
import { LANGUAGES } from '../../../domain/languages.ts';
import { convertPrice } from '../../../domain/prices.ts';
import { TONES } from '../../../domain/stylist/tones.ts';
import type { Rates, Settings } from '../../../domain/types.ts';
import { type Tone } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import type { Store } from '../../database/store/store.ts';
import { refreshRates } from '../planning/rates.ts';
import {
  centimetres,
  currencyCode,
  GARMENT_TYPES,
  hexColour,
  itemIds,
  number,
  pattern,
  textField,
} from './input.ts';

// The settings that a request may change.

const YOUNGEST = 5;
const tone = z.enum(Object.keys(TONES) as [Tone, ...Tone[]]);
const howOften = z.enum(['never', 'daily', 'weekly']);
const seenOrSaid = z.enum(['photo', 'you']);

/** What the person never or always wants to wear. */
const styleRule = z
  .object({
    id: z.string().max(40),
    say: z.enum(['never', 'love']),
    slot: z.enum(['outer', 'mid', 'top', 'bottom', 'full', 'shoes', 'extra']).optional(),
    type: z.enum(GARMENT_TYPES).optional(),
    tone: tone.optional(),
    cut: z.enum(['slim', 'straight', 'wide']).optional(),
    pattern: pattern.optional(),
    at: number,
    from: z.enum(['pictures', 'board']).optional(),
  })
  .refine(
    rule => rule.slot || rule.type || rule.tone || rule.cut || rule.pattern,
    'Say what this is about',
  );

/** What the person looks like, for the stylist. */
const look = z
  .object({
    skin: hexColour.nullable(),
    hair: hexColour.nullable(),
    eyes: hexColour.nullable(),
    bald: z.boolean().nullable(),
    born: z
      .number()
      .int()
      .min(1900)
      .max(new Date().getFullYear() - YOUNGEST)
      .nullable(),
    seems: z.enum(['younger', 'same', 'older']).nullable(),
    build: z.enum(['slim', 'average', 'athletic', 'broad', 'full']).nullable(),
    tones: z.partialRecord(tone, z.number().min(-1).max(1)).nullable(),
    note: textField(500).nullable(),
    src: z
      .object({ skin: seenOrSaid, hair: seenOrSaid, eyes: seenOrSaid, build: seenOrSaid })
      .partial(),
    rules: z.array(styleRule).max(60),
  })
  .partial();

const body = z
  .object({
    height: centimetres,
    chest: centimetres,
    waist: centimetres,
    hip: centimetres,
    shoulder: centimetres,
    arm: centimetres,
    inseam: centimetres,
    // garments that fit well, one for each part of the body
    refs: z
      .object({
        top: z.string(),
        mid: z.string(),
        outer: z.string(),
        bottom: z.string(),
        full: z.string(),
      })
      .partial(),
  })
  .partial();

const settingsPatch = z
  .object({
    name: textField(60),
    place: z.object({ name: textField(80), lat: number, lon: number }).nullable(),
    country: z.string().regex(/^[A-Z]{2}$/),
    currency: currencyCode,
    language: z.enum(LANGUAGES),
    dept: z.enum(['men', 'women', 'any']),
    dryer: z.boolean(),
    washDays: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .transform(days => [...new Set(days)].sort()),
    warm: number.min(-1).max(1),
    homeSet: itemIds(8),
    body,
    look,
    sizes: z.record(textField(40), textField(40)),
    budget: number.min(0).nullable(),
    shops: z.array(textField(80)).max(40),
    dealsEvery: howOften,
    mailEvery: howOften,
    mailShops: z.array(textField(80)).max(80),
    notifyAt: z.number().int().min(0).max(23),
    ntfy: z.string().url().or(z.literal('')).nullable(),
    morning: z.boolean(),
    calendars: z.array(z.string().url()).max(5),
    onboarded: z.boolean(),
    adultConfirmed: z.boolean(),
    flatAuto: z.boolean(),
    fitAuto: z.boolean(),
  })
  .partial();
type SettingsPatch = z.infer<typeof settingsPatch>;

export function addSettingsRoutes(context: AppContext) {
  const { app, store } = context;

  app.patch('/api/settings', async request => {
    const patch = settingsPatch.parse(request.body);
    const { currency: oldCurrency, budget: oldBudget } = store.getSettings();
    const { currency } = patch;
    const isNewCurrency = currency !== undefined && currency !== oldCurrency;
    if (isNewCurrency && oldBudget !== undefined && patch.budget === undefined) {
      patch.budget = await budgetIn(context, currency, oldBudget, oldCurrency);
    }
    return store.change(() => {
      if (isNewCurrency) {
        nameCurrencyOfPrices(store, oldCurrency);
      }
      store.setSettings(settingsFrom(patch, store.getSettings()));
      app.server.emit('dresser:settings', patch);
    }, 'Saved');
  });
}

/** The limit for finds means the same money in the new currency; without a rate there is none rather than a wrong one. */
async function budgetIn(context: AppContext, currency: string, amount: number, from: string) {
  await refreshRates(context).catch(() => {});
  const converted = convertPrice(amount, from, currency, context.store.getValue<Rates>('rates'));
  return converted === null ? null : Math.max(1, Math.round(converted));
}

/** A price without a name for its money was in the old currency. */
function nameCurrencyOfPrices(store: Store, currency: string) {
  for (const item of store.getAll('item')) {
    if (item.price !== undefined && !item.currency) {
      store.save('item', { ...item, currency });
    }
  }
}

/** Null takes a setting away. What is said about the looks is added to what is known. */
function settingsFrom(patch: SettingsPatch, { look }: Settings): Partial<Settings> {
  const next = {
    ...patch,
    ...(patch.look && { look: removeEmptyFields({ ...look, ...patch.look }) }),
  };
  return Object.fromEntries(
    Object.entries(next).map(([name, value]) => [name, value === null ? undefined : value]),
  );
}
