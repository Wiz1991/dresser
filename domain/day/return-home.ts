import { AppError } from '../app-error.ts';
import { getStatusAfterWearing } from '../clothes/cloth.ts';
import type { Did, Outing } from '../types.ts';
import type { Day } from './day.ts';
import type { DayStore } from './day-store.ts';

const WARMTH_STEP = 0.08;
const MOST_WARMTH = 0.6;

interface ComingHome {
  outing?: string;
  to?: Record<string, Did | 'wash'>;
  feel?: 'cold' | 'right' | 'warm';
}

export function comeHome(store: DayStore, day: Day, answers: ComingHome) {
  const { outing: outingId, to = {}, feel } = answers;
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

  day.finish(outing, { ...(feel && { feel }) });
  day.saveToday(today);
  learnWarmth(store, feel);

  if (!day.current(today)) {
    day.home();
  }
}

function comeHomeLate(store: DayStore, day: Day, { to = {}, feel }: ComingHome) {
  const answered = Object.keys(to).filter(itemId => store.get('item', itemId));

  for (const itemId of answered) {
    day.piece(itemId, toDid(to[itemId]));
  }

  learnWarmth(store, feel);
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

function learnWarmth(store: DayStore, feel: ComingHome['feel']) {
  if (!feel || feel === 'right') {
    return;
  }

  const step = feel === 'cold' ? WARMTH_STEP : -WARMTH_STEP;
  const warm = store.getSettings().warm + step;
  store.setSettings({ warm: Math.max(-MOST_WARMTH, Math.min(MOST_WARMTH, warm)) });
}
