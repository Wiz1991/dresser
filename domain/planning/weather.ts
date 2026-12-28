// The weather to dress for at a moment, and the question that makes for an outfit.
import type { OutfitContext } from '../outfits/context.ts';
import { getPerson } from '../stylist/person.ts';
import { HOUR } from '../time.ts';
import type { Occasion, State, Weather } from '../types.ts';

/** Weather that somebody said, which goes before any forecast. */
type Given = { temp?: number; rain?: boolean };

const getSum = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

/** How it feels in the hours around `at`. `known`: from the forecast or the person, not a guess. */
export function getWeatherAt(
  state: Pick<State, 'forecast'>,
  at: number,
  given?: Given,
): Weather & { known: boolean } {
  if (given?.temp !== undefined) {
    return { temp: given.temp, rain: !!given.rain, known: true };
  }
  const { forecast } = state;
  if (!forecast) {
    return { temp: 12, rain: false, known: false };
  }
  const { hours, days } = forecast;
  const near = hours.filter(hour => hour.at >= at - HOUR && hour.at <= at + 5 * HOUR);
  if (near.length) {
    return {
      temp: Math.round(getSum(near.map(hour => hour.feels)) / near.length),
      rain: near.some(hour => hour.rain >= 0.3),
      known: true,
    };
  }
  const last = hours.at(-1);
  if (last && at > last.at) {
    const middles = days.map(day => (day.min + day.max) / 2);
    return {
      temp: Math.round(getSum(middles) / Math.max(1, days.length)),
      rain: false,
      known: false,
    };
  }
  return { temp: Math.round(forecast.now.feels), rain: forecast.now.rain, known: true };
}

export function getOutfitContext(
  state: State,
  style: Occasion,
  at?: number,
  given?: Given,
): OutfitContext {
  const { settings } = state;
  const { temp, rain } = getWeatherAt(state, at ?? state.now, given);
  return {
    occ: style,
    now: state.now,
    at,
    temp,
    rain,
    warm: settings.warm,
    likes: settings.likes,
    log: state.log,
    again: state.again?.length ? new Set(state.again) : undefined,
    dryer: settings.dryer,
    dries: settings.dries,
    person: getPerson(state.items, settings),
  };
}
