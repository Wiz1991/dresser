import { AppError } from '../../../../domain/app-error.ts';
import { toStyle } from '../../../../domain/clothes/occasions.ts';
import { removeEmptyFields } from '../../../../domain/day/patch.ts';
import type { Packing } from '../../../../domain/planning/packing.ts';
import type { Fix } from '../../../../domain/planning/repair-trip.ts';
import { getSkyKey } from '../../../../domain/planning/trip-rules.ts';
import { planTripOutfits, repairTripOutfits } from '../../../../domain/planning/trips.ts';
import type { Occasion, State, Trip, TripHow } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { createId } from '../../../database/store/id.ts';
import {
  getTripWeather,
  keepLookedUpWeather,
  type TripWeather,
} from '../../planning/trip-temperature.ts';
import { getDailyWeather } from '../../planning/trip-weather.ts';

type ByDay<T> = Record<number, T>;

export interface TripChange {
  id?: string;
  place?: string;
  lat?: number;
  lon?: number;
  from?: number;
  days?: number;
  acts?: Occasion[];
  how?: Partial<Omit<TripHow, 'sky'>>;
  temp?: number;
  rain?: boolean;
  picks?: ByDay<string[] | null>;
  fresh?: boolean;
  hold?: boolean;
}

export interface SavedTrip {
  trip: Trip;
  packing: Packing;
  fixes: Fix[];
  state: State;
}

export async function saveTrip(context: AppContext, change: TripChange): Promise<SavedTrip> {
  const { store } = context;
  const before = change.id ? store.getOrFail('trip', change.id) : null;
  if (before?.state === 'done') {
    throw new AppError(409, 'done', 'That trip is over.');
  }

  const stay = stayAfter(before, change);
  const how = getHowAfter(before, change, stay);
  const swaps = getSwapsAfter(before, change, stay);
  const weather = await lookUpWeather(context, before, change, stay);
  if (weather.byDay.some(Boolean) && change.temp === undefined) {
    how.sky = { key: getSkyKey(stay), at: Date.now(), days: weather.byDay };
  }

  const requested: Trip = {
    ...(before ?? { id: createId('t'), packed: [], state: 'planned' as const }),
    place: stay.place,
    lat: stay.lat,
    lon: stay.lon,
    from: stay.from,
    days: stay.days,
    acts: Array.from(
      { length: stay.days },
      (_, day) => change.acts?.[day] ?? before?.acts[day] ?? toStyle(null),
    ),
    packed: stillPacked(context, before, how.not ?? []),
    how,
    swaps: Object.keys(swaps).length ? swaps : undefined,
    ...getTemperatureAfter(before, change, stay, weather.whole),
  };

  const state = store.getState('owner');
  const others = state.trips.filter(trip => trip.id !== requested.id);
  const mended = repairTripOutfits({ ...state, trips: others }, requested);
  const keepsOutfits = change.hold || requested.swaps;

  store.change(() =>
    store.save(
      'trip',
      removeEmptyFields({ ...requested, swaps: keepsOutfits ? mended.swaps : undefined }),
    ),
  );

  keepLookedUpWeather(context);

  const stateNow = store.getState('owner');
  const trip = stateNow.trips.find(one => one.id === requested.id)!;
  return { trip, packing: planTripOutfits(stateNow, trip), fixes: mended.fixes, state: stateNow };
}

interface Stay {
  place: string;
  lat?: number;
  lon?: number;
  from: number;
  days: number;
  isSame: boolean;
}

function stayAfter(before: Trip | null, change: TripChange): Stay {
  const from = change.from ?? before?.from;
  const wantedDays = change.days ?? before?.days;
  const place = (change.place ?? before?.place ?? '').slice(0, 80);
  if (!place || from === undefined || !wantedDays) {
    throw new AppError(400, 'invalid', 'A trip needs a place and dates.');
  }

  const days = Math.max(1, Math.min(60, wantedDays));
  const hasMoved = change.place !== undefined && change.place !== before?.place;
  const { lat, lon } = (hasMoved ? change : before) ?? {};
  const isSame = !!before && !hasMoved && before.from === from && before.days === days;
  return { place, lat, lon, from, days, isSame };
}

function isInsideTrip<T>(byDay: ByDay<T> | undefined, days: number): ByDay<T> | undefined {
  const inside = Object.entries(byDay ?? {}).filter(([day]) => +day < days);
  return inside.length ? (Object.fromEntries(inside) as ByDay<T>) : undefined;
}

function getHowAfter(before: Trip | null, change: TripChange, { days, isSame }: Stay): TripHow {
  const old = before?.how ?? {};
  const given = change.how ?? {};
  const notPacked = given.not ?? old.not;

  return removeEmptyFields({
    what: isInsideTrip(given.what ?? old.what, days),
    sweat: isInsideTrip(given.sweat ?? old.sweat, days),
    wash: (given.wash ?? old.wash)?.filter(day => day < days),
    bag: 'bag' in given ? given.bag : old.bag,
    not: notPacked?.length ? notPacked : undefined,
    ...(isSame && old.sky && { sky: old.sky }),
  });
}

function getSwapsAfter(before: Trip | null, change: TripChange, { days }: Stay): ByDay<string[]> {
  const swaps = change.fresh ? {} : { ...isInsideTrip(before?.swaps, days) };

  for (const [day, ids] of Object.entries(change.picks ?? {})) {
    if (+day >= days) {
      continue;
    }

    if (ids?.length) {
      swaps[+day] = ids;
    } else {
      delete swaps[+day];
    }
  }

  return swaps;
}

type DailyWeather = Awaited<ReturnType<typeof getDailyWeather>>;

async function lookUpWeather(
  context: AppContext,
  before: Trip | null,
  change: TripChange,
  { lat, lon, from, days, isSame }: Stay,
): Promise<{ byDay: DailyWeather; whole: TripWeather | null }> {
  if (lat === undefined || lon === undefined) {
    return { byDay: [], whole: null };
  }

  const isKnown = change.temp !== undefined || (isSame && before?.temp !== undefined);

  const [byDay, whole] = await Promise.all([
    getDailyWeather(lat, lon, from, days).catch((): DailyWeather => []),
    isKnown
      ? null
      : getTripWeather(context, lat, lon, from, days).catch((): TripWeather | null => null),
  ]);

  return { byDay, whole };
}

function getTemperatureAfter(
  before: Trip | null,
  change: TripChange,
  { isSame }: Stay,
  whole: TripWeather | null,
): Partial<Pick<Trip, 'temp' | 'rain' | 'weather'>> {
  if (change.temp !== undefined || change.rain !== undefined) {
    return {
      temp: change.temp ?? whole?.temp ?? before?.temp,
      rain: change.rain ?? whole?.rain ?? before?.rain ?? false,
      weather: before?.weather && { ...before.weather, set: { temp: true, rain: true } },
    };
  }

  if (whole) {
    return { temp: whole.temp, rain: whole.rain, weather: undefined };
  }

  return isSame ? {} : { temp: undefined, rain: undefined, weather: undefined };
}

function stillPacked({ store }: AppContext, before: Trip | null, notPacked: string[]): string[] {
  return (before?.packed ?? []).filter(packed => {
    if (packed.startsWith('basic:')) {
      return true;
    }

    const item = store.get('item', packed);
    return !!item && !notPacked.includes(item.id) && !notPacked.includes(item.type);
  });
}
