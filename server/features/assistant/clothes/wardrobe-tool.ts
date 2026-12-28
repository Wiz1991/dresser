// The tool a model plans outfits with: every garment with what matters for wearing it.
import { z } from 'zod';
import { getWarmth, isWool } from '../../../../domain/clothes/cloth.ts';
import { getDressiness, getSlot, SLOTS } from '../../../../domain/clothes/kinds.ts';
import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { getLocation } from '../../../../domain/laundry/availability.ts';
import { suitsStyle } from '../../../../domain/outfits/style-match.ts';
import { suggestOutfit } from '../../../../domain/outfits/suggest-outfit.ts';
import { getAvailabilityAt } from '../../../../domain/planning/timeline.ts';
import { describeWearDays } from '../../../../domain/planning/trip-rules.ts';
import { getOutfitContext } from '../../../../domain/planning/weather.ts';
import type { Item, Occasion, State } from '../../../../domain/types.ts';
import { describeItem } from '../garment-facts.ts';
import {
  createTool,
  formatShortDate,
  getCurrentState,
  getUsableItems,
  optional,
  optionalText,
  parseTime,
  style,
  type Turn,
} from '../turn.ts';

const Question = z.object({
  date: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).describe('When it is worn, YYYY-MM-DD'),
  style: optional(style),
  temperature: optional(z.number()).describe('What a day outside feels like, °C'),
  rain: optional(z.boolean()),
  trip: optional(optionalText(60)).describe('Id of the trip it is for'),
});
type Question = z.output<typeof Question>;
type AvailabilityOf = ReturnType<typeof getAvailabilityAt>;

export const createWardrobeTool = (turn: Turn) =>
  createTool(
    turn,
    'All clothes of the person that can be worn outside, with what they are made of, how warm and dressy they are, whether they are clean on a date and how long one can be worn before a wash. For planning outfits. With a style and a temperature also outfits that go well together.',
    Question,
    question => {
      turn.step('Checking the wardrobe');
      const now = getCurrentState(turn);
      const time = question.date
        ? getUsableItems(parseTime(question.date, '10:00'), now.now, 'date')
        : now.now;
      const trip = now.trips.find(one => one.id === question.trip);
      const getAvailability = getAvailabilityAt(now, time, trip?.id);
      const outdoor = now.items.filter(item => !item.home && getSlot(item) !== 'base');
      const place = (item: Item) => SLOTS.indexOf(getSlot(item));
      return {
        pieces: [...outdoor]
          .sort((one, other) => place(one) - place(other))
          .slice(0, 200)
          .map(item => ({
            ...describeForWearing(item),
            state: trip?.state === 'away' ? stateAway(item) : stateThen(item, now, getAvailability),
          })),
        ...(question.style && {
          suits_this_style: outdoor
            .filter(item => suits(item, question.style!))
            .map(item => item.id),
          good_outfits: goodOutfits(now, question, question.style, time, getAvailability),
        }),
        scale: 'warmth: 1 is a T-shirt, 6 a winter coat. dressy: 1 is for the sofa, 5 is black tie',
      };
    },
  );

const describeForWearing = (item: Item) => ({
  ...describeItem(item),
  ...(item.comp.length && {
    material: item.comp
      .slice(0, 3)
      .map(({ pct, fibre }) => `${pct}% ${fibre.slice(0, 20)}`)
      .join(', '),
  }),
  warmth: Math.round(getWarmth(item) * 10),
  dressy: Math.round(getDressiness(item) * 10) / 10,
  can_be_worn: describeWearDays(item),
  ...(isWool(item) && { wool: true }),
  ...(item.rain && { for_rain: true }),
  ...(item.sport && { for_sport: true }),
});

/** On a trip only what is in the suitcase counts. */
const stateAway = (item: Item) => (item.status === 'packed' ? 'in the suitcase' : 'at home');
function stateThen(item: Item, now: State, getAvailability: AvailabilityOf): string {
  const available = getAvailability(item);
  const place = getLocation(item, now.now, now.settings).k;
  if (available.k === 'yes') {
    return place === 'ready' ? 'ready' : 'clean by then';
  }
  if (available.k === 'wash') {
    return `needs a wash by ${formatShortDate(available.by!)}`;
  }
  return place === 'away' ? 'not at home' : 'not clean by then';
}

const suits = (item: Item, occasion: Occasion) =>
  suitsStyle(item, occasion) && Math.abs(getDressiness(item) - OCCASION_INFO[occasion].f) <= 1.3;
function goodOutfits(
  now: State,
  { temperature, rain }: Question,
  occasion: Occasion,
  time: number,
  getAvailability: AvailabilityOf,
): string[][] {
  const weather = temperature == null ? undefined : { temp: temperature, rain: !!rain };
  const { ready, wash } = suggestOutfit(now.items, getOutfitContext(now, occasion, time, weather), {
    n: 5,
    avail: getAvailability,
  });
  const outfits = ready.length ? ready : [wash?.outfit ?? []].flat();
  return outfits.map(outfit => outfit.ids);
}
