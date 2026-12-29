import { addDays, getLocalDate } from '../../../../domain/time.ts';
import type { GarmentType, State } from '../../../../domain/types.ts';

export interface Example {
  text: string;
  name?: string;
  about?: string;
}

const SHOWN = 3;
const DINNER: Example = { text: 'Dinner on Friday at 20:00' };
const FOR_HOME: GarmentType[] = ['tee', 'sweats'];
const SHORT_TRIP = 3;

const formatDate = (at: number) =>
  getLocalDate(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

function suggestTrip(state: State): Example[] {
  const [notice] = state.notices
    .filter(({ key, due }) => key.startsWith('trip-suggest:') && due && due > state.now)
    .sort((one, other) => one.due! - other.due!);
  if (!notice) {
    return [];
  }

  const place = /^Pack for (.+)\?$/.exec(notice.title)?.[1];
  const days = Number(/, (\d+) days/.exec(notice.body ?? '')?.[1] ?? 0);
  if (!place || place === 'your trip' || !days) {
    return [];
  }

  const start = notice.due!;
  const end = addDays(start, days - 1);
  return [{ text: `${place}, ${formatDate(start)} to ${formatDate(end)}` }];
}

function changeTrip(state: State): Example[] {
  const [trip] = state.trips
    .filter(({ state: stage, from }) => (stage ?? 'planned') === 'planned' && from > state.now)
    .sort((one, other) => one.from - other.from);
  if (!trip) {
    return [];
  }

  const canWash = trip.how?.bag === 'hand' && trip.days > SHORT_TRIP;
  const text = canWash ? `Can wash on day ${Math.ceil(trip.days / 2)}` : 'Hand luggage only';
  return [{ name: trip.place, about: trip.id, text }];
}

function changePlan(state: State): Example[] {
  const [plan] = state.plans
    .filter(plan => !plan.hidden && plan.at > state.now)
    .sort((one, other) => one.at - other.at);

  return plan ? [{ name: plan.title, about: plan.id, text: 'Another outfit' }] : [];
}

function sayWhatIsOn({ items, settings }: State): Example[] {
  const homeClothes = items.filter(item => settings.homeSet.includes(item.id));
  const softClothes = items.filter(item => item.home || FOR_HOME.includes(item.type));
  const clothes = (homeClothes.length ? homeClothes : softClothes).slice(0, 2);
  if (!clothes.length) {
    return [];
  }

  const names = clothes.map(item => item.name.toLowerCase()).join(' and the ');
  return [{ text: `I'm wearing the ${names} at home` }];
}

const washDarks = ({ items }: State): Example[] =>
  items.some(item => item.status === 'basket') ? [{ text: 'Wash the darks' }] : [];

export function listExamples(state: State, isPlanning: boolean): Example[] {
  const examples = isPlanning
    ? [...suggestTrip(state), ...changeTrip(state), ...changePlan(state)]
    : [...sayWhatIsOn(state), ...suggestTrip(state), ...washDarks(state)];

  return [...examples, DINNER].slice(0, SHOWN);
}
