import { AppError } from '../../domain/app-error.ts';
import type { Store } from '../database/store/store.ts';
import { getPersonLimit, isTrial, USES, type Use } from '../server-settings.ts';

const USED_UP: Record<Use, string> = {
  messages: 'You have used all your messages for this month. You get more on the 1st.',
  readings: 'You have used all your AI reading for this month. You get more on the 1st.',
  searches: 'You have used all your shop searches for this month. You get more on the 1st.',
  recordings: 'You have used all your voice messages for this month. Type it instead.',
  pictures: 'You have used all your AI pictures for this month. You get more on the 1st.',
};

const TRIAL_OVER = 'Your AI trial is used up.';
const NOT_INCLUDED = 'This isn’t part of your account.';
export const USED_UP_BY_PERSON = [...Object.values(USED_UP), TRIAL_OVER, NOT_INCLUDED];

const STORED = 'uses';

interface Counted {
  period: string;
  counts: Partial<Record<Use, number>>;
}

const FIRST_ZONE_OF_ALL = 'Pacific/Kiritimati';

const getMonth = (time: number, timeZone?: string) =>
  new Date(time).toLocaleDateString('sv', { timeZone }).slice(0, 7);

const getPeriod = (store: Store, time = Date.now()) =>
  isTrial() ? 'trial' : getMonth(time, store.getZones().at(-1)?.zone);

function getCounted(store: Store): Counted {
  const period = getPeriod(store);
  const stored = store.getValue<Counted>(STORED);

  const hasBegunElsewhere =
    !isTrial() &&
    !!stored &&
    stored.period > period &&
    stored.period <= getMonth(Date.now(), FIRST_ZONE_OF_ALL);

  return stored?.period === period || hasBegunElsewhere ? stored! : { period, counts: {} };
}

function addUses(store: Store, use: Use, change: number) {
  const { period, counts } = getCounted(store);
  const count = Math.max(0, (counts[use] ?? 0) + change);
  store.setValue(STORED, { period, counts: { ...counts, [use]: count } } satisfies Counted);
}

export function hasUsesLeft(store: Store, use: Use): boolean {
  const most = getPersonLimit(use);
  return most === null || (getCounted(store).counts[use] ?? 0) < most;
}

export const isIncluded = (store: Store, use: Use): boolean =>
  getPersonLimit(use) !== 0 && (!isTrial() || hasUsesLeft(store, use));

function getSentence(use: Use) {
  if (getPersonLimit(use) === 0) {
    return NOT_INCLUDED;
  }

  return isTrial() ? TRIAL_OVER : USED_UP[use];
}

export function requireUsesLeft(store: Store, use: Use) {
  if (!hasUsesLeft(store, use)) {
    throw new AppError(403, 'person_limit', getSentence(use));
  }
}

export function takeUse(store: Store, use: Use): () => void {
  if (getPersonLimit(use) === null) {
    return () => {};
  }

  requireUsesLeft(store, use);
  addUses(store, use, 1);
  const { period } = getCounted(store);
  return () => giveBack(store, use, period);
}

function giveBack(store: Store, use: Use, period: string) {
  if (getCounted(store).period === period) {
    addUses(store, use, -1);
  }
}

export function giveBackTakenAt(store: Store, use: Use, time: number) {
  if (getPersonLimit(use) !== null) {
    giveBack(store, use, getPeriod(store, time));
  }
}

export function getLimitedUses(store: Store) {
  const { counts } = getCounted(store);

  const uses = USES.flatMap(name => {
    const most = getPersonLimit(name);
    return most ? [{ name, used: counts[name] ?? 0, most }] : [];
  });

  return { isTrial: isTrial(), uses };
}
