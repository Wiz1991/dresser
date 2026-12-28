// Trips and events in the conversation, for a model: looking up places, the weather and what is planned. Outfits always keep to shared/logic.ts, whoever chose them.

import { z } from 'zod';
import {
  type Event,
  findEvent,
  findStyle,
  OCCASION_INFO,
} from '../../../domain/clothes/occasions.ts';
import { AppError } from '../../../domain/fail.ts';
import { getPieces } from '../../../domain/outfits/outfit.ts';
import { getUpcomingOutfits } from '../../../domain/planning/timeline.ts';
import { planTripOutfits } from '../../../domain/planning/trips.ts';
import { getWeatherAt } from '../../../domain/planning/weather.ts';
import { DAY, formatClock, toDayKey } from '../../../domain/time.ts';
import type { State } from '../../../domain/types.ts';
import { type Plan } from '../../../domain/types.ts';
import { type AppContext } from '../../context.ts';
import { searchPlaces } from '../planning/open-meteo.ts';
import { getTripWeather } from '../planning/trip-temperature.ts';
import { getDailyWeather } from '../planning/trip-weather.ts';
import { describeTrip } from './plans/describe-trip.ts';
import { lookUpPlace } from './plans/find-town.ts';
import { type SavedEvent, saveEvent } from './plans/save-event.ts';
import { saveTripTool } from './plans/save-trip-tool.ts';
import { addDays } from './plans/trip-dates.ts';
import {
  createTool,
  day,
  formatLongDate,
  formatShortDate,
  getCurrentState,
  getUsableItems,
  hour,
  type Kit,
  optional,
  optionalText,
  parseTime,
  style,
  type Turn,
} from './turn.ts';

// The tool a model makes and changes events with.

const Request = z.object({
  id: optional(optionalText(60)).describe('Only for an event that exists'),
  title: optional(optionalText(80)).describe('Short, without the date: "Dinner with Anna"'),
  date: optional(day),
  time: optional(hour),
  style: optional(style),
  place: optional(optionalText(80)),
  pieces: optional(z.array(optionalText(60)).max(12)).describe(
    'Ids from the wardrobe. Leave out to let the app choose',
  ),
  leave_at_home: optional(z.array(optionalText(60)).max(40)).describe(
    'Kinds or ids it must not contain',
  ),
  another_outfit: optional(z.boolean()),
});
type Request = z.output<typeof Request>;

const saveEventTool = (turn: Turn) =>
  createTool(
    turn,
    'Make an event such as a dinner or a meeting, or change one when id is given. The app answers with the outfit for it.',
    Request,
    request => {
      turn.step('Choosing an outfit');
      const { store } = turn.r;
      const before = request.id ? store.getOrFail('plan', request.id) : null;
      if (!before && (!request.title || !request.date)) {
        throw new AppError(400, 'invalid', 'A new event needs title and date.');
      }
      const time = timeFor(request, before);
      const unknown = (request.pieces ?? []).filter(id => !store.get('item', id));
      const saved = saveEvent(turn.r, {
        id: before?.id,
        title: request.title ?? undefined,
        occ: request.style ?? findStyle(request.title ?? '') ?? undefined,
        at: time,
        place: request.place ?? undefined,
        ids: request.pieces?.filter(id => !unknown.includes(id)),
        not: request.leave_at_home ?? undefined,
        another: request.another_outfit ?? undefined,
      });
      turn.card({ kind: 'plan', id: saved.plan.id });
      return describeSaved(turn, saved, unknown);
    },
  );

const USUAL_TIME: Record<Event, string> = {
  work: '09:00',
  sport: '10:00',
  day: '11:00',
  formal: '12:00',
  date: '19:30',
  evening: '19:30',
};
/** When only the date or only the time is given, the other half stays as it was. */
function timeFor({ title, date, time }: Request, before: Plan | null): number | undefined {
  if (!date && !time) {
    return undefined;
  }
  const usual = before ? formatClock(before.at) : USUAL_TIME[findEvent(title ?? '') ?? 'day'];
  return getUsableItems(parseTime(date ?? toDayKey(before!.at), time ?? usual), Date.now(), 'date');
}

function describeSaved(turn: Turn, { plan, items, toWash, fixes }: SavedEvent, unknown: string[]) {
  const weather = getWeatherAt(getCurrentState(turn), Math.max(plan.at, Date.now()), plan);
  const outfit = items.map(item => item.name);
  return {
    id: plan.id,
    title: plan.title,
    when: `${formatShortDate(plan.at)} ${formatClock(plan.at)}`,
    style: OCCASION_INFO[plan.occ].label,
    outfit: outfit.length ? outfit : 'nothing suitable in the wardrobe',
    ...(weather.known && {
      weather: `${Math.round(weather.temp)} °C${weather.rain ? ', rain' : ''}`,
    }),
    changed_by_the_rules: [
      ...fixes,
      ...unknown.map(id => `${id.slice(0, 60)} is not in the wardrobe`),
    ],
    wash_before: toWash.map(
      ({ item, by: deadline }) => `${item.name} by ${formatShortDate(deadline)}`,
    ),
  };
}

/** Takes a trip or an event away, with a way back. An event out of a calendar is only hidden. */
function deleteTripOrEvent(turn: Turn, wantedId: string): { title: string } {
  const { store } = turn.r;
  const trip = store.get('trip', wantedId);
  const plan = trip ? undefined : store.getOrFail('plan', wantedId);
  const { undo } = store.change(() => {
    if (trip) {
      if (trip.state === 'away') {
        unpack(turn.r, trip.packed);
      }
      store.delete('trip', trip.id);
    } else if (plan!.source === 'calendar') {
      store.save('plan', { ...plan!, hidden: true });
    } else {
      store.delete('plan', plan!.id);
    }
  }, 'Deleted');
  const title = trip?.place ?? plan!.title;
  turn.done({ id: wantedId, title, text: 'Deleted', undo });
  return { title };
}

function unpack({ store }: AppContext, packed: string[]) {
  for (const itemId of packed) {
    const item = store.get('item', itemId);
    if (item?.status === 'packed') {
      store.save('item', { ...item, status: 'ready', updated: Date.now() });
    }
  }
}

export const createPlanTools: Kit = turn => ({
  find_place: findPlaceTool(turn),
  weather: weatherTool(turn),
  plans: plansTool(turn),
  save_trip: saveTripTool(turn),
  save_event: saveEventTool(turn),
  delete_trip_or_event: deleteTool(turn),
});

const findPlaceTool = (turn: Turn) =>
  createTool(
    turn,
    'Find towns by name. Only needed when a name could mean several places.',
    z.object({ name: optionalText(80) }),
    async ({ name }) => {
      turn.step(`Looking up ${name.slice(0, 40)}`);
      const found = (await searchPlaces(name)).slice(0, 6);
      return {
        places: found.map(place => {
          const id = 'place' + (turn.found.size + 1);
          turn.found.set(id, place);
          return { id, name: place.name, region: place.region, country: place.country };
        }),
      };
    },
  );

/* ---------- weather ---------- */
const WeatherQuestion = z.object({
  place: optionalText(80).describe('Name of a town, or an id from find_place'),
  country: optional(optionalText(60)),
  from: day,
  days: z.number().int().min(1).max(60),
});
const weatherTool = (turn: Turn) =>
  createTool(
    turn,
    'The weather at a place on given dates: day by day where the forecast reaches, else what is usual there at that time of the year.',
    WeatherQuestion,
    async question => {
      const from = getUsableItems(parseTime(question.from), Date.now(), 'from');
      const place = await lookUpPlace(turn, question.place, question.country);
      turn.step(`Checking the weather in ${place.name}`);
      const [byDay, whole] = await Promise.all([
        getDailyWeather(place.lat, place.lon, from, question.days).catch(() => []),
        getTripWeather(turn.r, place.lat, place.lon, from, question.days),
      ]);
      return {
        place: place.name,
        country: place.country,
        kind: whole.kind === 'usual' ? 'usual for these dates, not a forecast' : 'forecast',
        unit: '°C',
        all: { min: whole.min, max: whole.max, feels_like_by_day: whole.temp, rain: whole.rain },
        ...(byDay.some(Boolean) && { days: describeDays(from, byDay) }),
      };
    },
  );
/** Days that the forecast does not reach are left out. */
const describeDays = (from: number, byDay: Awaited<ReturnType<typeof getDailyWeather>>) =>
  byDay.flatMap((weather, index) => {
    if (!weather) {
      return [];
    }
    return [
      {
        day: index + 1,
        date: formatShortDate(addDays(from, index)),
        min: weather.min,
        max: weather.max,
        rain: weather.rain,
        chance_of_rain: weather.chance,
        wind: weather.wind,
      },
    ];
  });

/* ---------- what is planned ---------- */
const plansTool = (turn: Turn) =>
  createTool(
    turn,
    'What is coming up: events, those of the calendar included, and trips with their days.',
    z.object({}),
    () => {
      turn.step('Checking the calendar');
      const now = getCurrentState(turn);
      return {
        now: `${formatLongDate(now.now)}, ${formatClock(now.now)}`,
        events: getUpcomingOutfits(now, 60).slice(0, 40).map(describeEvent),
        trips: describeTrips(now),
        in_the_calendar_without_a_trip: describeSuggestions(now),
      };
    },
  );
const describeEvent = ({ plan, pick }: ReturnType<typeof getUpcomingOutfits>[number]) => ({
  id: plan.id,
  title: plan.title.slice(0, 80),
  when: `${formatShortDate(plan.at)} ${formatClock(plan.at)}`,
  date: toDayKey(plan.at),
  style: OCCASION_INFO[plan.occ].label,
  ...(plan.place && { place: plan.place.slice(0, 80) }),
  ...(plan.source === 'calendar' && { from_calendar: true }),
  outfit: pick ? getPieces(pick.o).map(item => item.name) : 'none',
});
const describeTrips = (now: State) =>
  now.trips
    .filter(trip => trip.state !== 'done' && trip.from + trip.days * DAY > now.now)
    .slice(0, 10)
    .map(trip => ({
      state: trip.state,
      ...describeTrip({ trip, packing: planTripOutfits(now, trip), fixes: [], state: now }),
    }));
const describeSuggestions = (now: State) =>
  now.notices
    .filter(notice => notice.key.startsWith('trip-suggest:'))
    .slice(0, 5)
    .map(notice => ({
      text: (notice.body ?? '').split('. ')[0].slice(0, 120),
      date: notice.due && toDayKey(notice.due),
    }));

/* ---------- deleting ---------- */
const deleteTool = (turn: Turn) =>
  createTool(
    turn,
    'Delete one trip or event, only when the person asks for it in their last message. They can undo it.',
    z.object({ id: optionalText(60) }),
    ({ id }) => {
      if (turn.deleted) {
        throw new AppError(
          409,
          'one',
          'Only one thing can be deleted at a time. Ask the person to say so again for the next one.',
        );
      }
      const { title } = deleteTripOrEvent(turn, id);
      turn.deleted++;
      return { deleted: title, can_be_undone: true };
    },
  );
