import { AppError } from '../../../../domain/app-error.ts';
import type { Place } from '../../planning/weather-request.ts';
import { searchPlaces } from '../../planning/weather-source.ts';
import type { Turn } from '../turn.ts';

async function findTown(name: string, country?: string | null): Promise<Place | undefined> {
  const [town, region] = name.split(/\s*,\s*/);
  const found = await searchPlaces(town);
  const hint = (country || region || '').toLowerCase();
  return found.find(one => !hint || isIn(one, hint)) ?? found[0];
}

const isIn = (place: Place, hint: string) =>
  [place.country, place.region ?? '', place.code ?? '']
    .map(name => name.toLowerCase())
    .some(name => name === hint || (hint.length > 3 && name.includes(hint)));

export async function lookUpPlace(
  turn: Turn,
  name: string,
  country?: string | null,
): Promise<Place> {
  const known = turn.found.get(name);
  if (known) {
    return known;
  }

  const shownName = name.slice(0, 40);
  turn.step(`Looking up ${shownName}`);
  const found = await findTown(name, country);
  if (!found) {
    throw new AppError(404, 'not_found', `Couldn’t find a town called ${shownName}.`);
  }

  return found;
}
