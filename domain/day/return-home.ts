import { AppError } from '../app-error.ts';
import { getStatusAfterWearing } from '../clothes/cloth.ts';
import type { Did, Outing, Settings } from '../types.ts';
import type { Day } from './day.ts';
import type { DayStore } from './day-store.ts';

const WARMTH_STEP = 0.08;
const MOST_WARMTH = 0.6;
const MOST_LIKES = 4;

interface ComingHome {
  outing?: string;
  to?: Record<string, Did | 'wash'>;
  feel?: 'cold' | 'right' | 'warm';
  like?: 1 | -1;
}

export function comeHome(store: DayStore, day: Day, answers: ComingHome) {
  const { outing: outingId, to = {}, feel, like } = answers;
  const today = day.today();
  const outing = outingId ? today.find(({ id }) => id === outingId) : day.current(today);

  if (!outing) {
    if (day.isOvertaken(today)) {
      comeHomeLate(store, day, answers);
      return;
    }

    throw new AppError(409, 'not_out', 'Nothing is being worn right now.');
  }

  for (const itemId of outing.ids) {
    if (!outing.did[itemId]) {
      putAwayAsTold(store, day, outing, itemId, to[itemId]);
    }
  }

  day.finish(outing, { ...(feel && { feel }), ...(like && { like }) });
  day.saveToday(today);
  learnFrom(store, outing.ids, { feel, like });

  if (!day.current(today)) {
    day.home();
  }
}

function comeHomeLate(store: DayStore, day: Day, { to = {}, feel, like }: ComingHome) {
  const answered = Object.keys(to).filter(itemId => store.get('item', itemId));

  for (const itemId of answered) {
    day.piece(itemId, toDid(to[itemId]));
  }

  learnFrom(store, answered, { feel, like });
}

const toDid = (told: Did | 'wash'): Did => (told === 'wash' ? 'basket' : told);

function putAwayAsTold(
  store: DayStore,
  day: Day,
  outing: Outing,
  itemId: string,
  told?: Did | 'wash',
) {
  if (!told) {
    day.putAwayAsUsual(outing, itemId);
    return;
  }

  const item = store.get('item', itemId);
  const isAlwaysAgain = told === 'again' && item && getStatusAfterWearing(item) === 'wardrobe';
  day.putAway(outing, itemId, isAlwaysAgain ? 'worn' : toDid(told), true);
}

function learnFrom(
  store: DayStore,
  ids: string[],
  { feel, like }: Pick<ComingHome, 'feel' | 'like'>,
) {
  const { warm, likes } = store.getSettings();
  const learned: Partial<Settings> = {};

  if (feel && feel !== 'right') {
    const step = feel === 'cold' ? WARMTH_STEP : -WARMTH_STEP;
    learned.warm = within(MOST_WARMTH, warm + step);
  }

  if (like) {
    learned.likes = withLikes(likes, ids, like);
  }
  if (Object.keys(learned).length) {
    store.setSettings(learned);
  }
}

function withLikes(likes: Settings['likes'], ids: string[], like: 1 | -1) {
  const next = { ...likes };

  for (const itemId of ids) {
    next[itemId] = within(MOST_LIKES, (next[itemId] ?? 0) + like);
  }

  return next;
}

const within = (most: number, value: number) => Math.max(-most, Math.min(most, value));
