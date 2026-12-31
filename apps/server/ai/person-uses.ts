import { AppError } from '@komoda/domain/app-error.ts';
import type { Store } from '../database/store/store.ts';
import { getPlan } from '../features/session/plan.ts';
import {
  type Allowance,
  getPersonLimit,
  getPlanLimits,
  isTrial as isTrialForAll,
  type Plan,
  USES,
  type Use,
} from '../server-settings.ts';

const USED_UP: Record<Use, string> = {
  messages: 'You have used all your messages for this month. You get more on the 1st.',
  readings: 'You have used all your AI reading for this month. You get more on the 1st.',
  searches: 'You have used all your shop searches for this month. You get more on the 1st.',
  recordings: 'You have used all your voice messages for this month. Type it instead.',
  pictures: 'You have used all your AI pictures for this month. You get more on the 1st.',
  tryons: 'You have used all your try-ons for this month. You get more on the 1st.',
};

const TRIAL_OVER = 'Your AI trial is used up.';
const NOT_INCLUDED = 'This isn’t part of your account.';
export const USED_UP_BY_PERSON = [...Object.values(USED_UP), TRIAL_OVER, NOT_INCLUDED];

const STORED = 'uses';

interface Counted {
  period: string;
  counts: Partial<Record<Use, number>>;
  start?: Partial<Record<Plan, Partial<Record<Use, number>>>>;
}

const isTrial = (store: Store) => isTrialForAll() && !getPlan(store);

function getAllowance(store: Store, use: Use): Allowance | null {
  const plan = getPlan(store);
  if (plan) {
    return getPlanLimits(plan)[use] ?? { month: 0, start: 0 };
  }

  const month = getPersonLimit(use === 'tryons' ? 'pictures' : use);
  return month === null ? null : { month, start: 0 };
}

const getCountedAs = (store: Store, use: Use): Use =>
  use === 'tryons' && !getPlan(store) ? 'pictures' : use;

const FIRST_ZONE_OF_ALL = 'Pacific/Kiritimati';

const getMonth = (time: number, timeZone?: string) =>
  new Date(time).toLocaleDateString('sv', { timeZone }).slice(0, 7);

const getPeriod = (store: Store, time = Date.now()) =>
  isTrial(store) ? 'trial' : getMonth(time, store.getZones().at(-1)?.zone);

function getCounted(store: Store): Counted {
  const period = getPeriod(store);
  const stored = store.getValue<Counted>(STORED);

  const hasBegunElsewhere =
    !isTrial(store) &&
    !!stored &&
    stored.period > period &&
    stored.period <= getMonth(Date.now(), FIRST_ZONE_OF_ALL);

  return stored?.period === period || hasBegunElsewhere
    ? stored!
    : { period, counts: {}, start: stored?.start };
}

function getUsed(store: Store, use: Use) {
  const { counts, start } = getCounted(store);
  const plan = getPlan(store);

  return {
    month: counts[getCountedAs(store, use)] ?? 0,
    start: (plan && start?.[plan]?.[use]) ?? 0,
  };
}

function setUsed(store: Store, use: Use, used: Allowance) {
  const { period, counts, start } = getCounted(store);
  const plan = getPlan(store);

  store.setValue(STORED, {
    period,
    counts: { ...counts, [getCountedAs(store, use)]: used.month },
    start: plan ? { ...start, [plan]: { ...start?.[plan], [use]: used.start } } : start,
  } satisfies Counted);
}

export function hasUsesLeft(store: Store, use: Use): boolean {
  const most = getAllowance(store, use);
  const used = getUsed(store, use);
  return !most || used.month < most.month || used.start < most.start;
}

export function isIncluded(store: Store, use: Use): boolean {
  const most = getAllowance(store, use);
  const comesBack = !most || (most.month > 0 && !isTrial(store));
  return comesBack || hasUsesLeft(store, use);
}

function getSentence(store: Store, use: Use) {
  const { month, start } = getAllowance(store, use)!;
  if (!month && !start) {
    return NOT_INCLUDED;
  }

  return !month || isTrial(store) ? TRIAL_OVER : USED_UP[getCountedAs(store, use)];
}

export function requireUsesLeft(store: Store, use: Use) {
  if (!hasUsesLeft(store, use)) {
    store.emit('used up', use);
    throw new AppError(403, 'person_limit', getSentence(store, use));
  }
}

export function takeUse(store: Store, use: Use): () => void {
  const most = getAllowance(store, use);
  if (!most) {
    return () => {};
  }

  requireUsesLeft(store, use);
  const { month, start } = getUsed(store, use);
  const isOfMonth = month < most.month;
  setUsed(store, use, isOfMonth ? { month: month + 1, start } : { month, start: start + 1 });
  const { period } = getCounted(store);
  return () => giveBack(store, use, period);
}

function giveBack(store: Store, use: Use, period: string) {
  const most = getAllowance(store, use);
  if (!most || getCounted(store).period !== period) {
    return;
  }

  const { month, start } = getUsed(store, use);
  const isOfStart = start > 0 && month >= most.month;
  const left = isOfStart ? { month, start: start - 1 } : { month: Math.max(0, month - 1), start };
  setUsed(store, use, left);
}

export const giveBackTakenAt = (store: Store, use: Use, time: number) =>
  giveBack(store, use, getPeriod(store, time));

export function getLimitedUses(store: Store) {
  const uses = USES.filter(use => getCountedAs(store, use) === use).flatMap(name => {
    const most = getAllowance(store, name);
    if (!most?.month && !most?.start) {
      return [];
    }

    const used = getUsed(store, name);

    return used.start >= most.start
      ? [{ name, used: used.month, most: most.month }]
      : [{ name, used: used.month + used.start, most: most.month + most.start }];
  });

  return { isTrial: isTrial(store), uses };
}
