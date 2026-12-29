import { capitalise } from '../../../domain/clothes/names.ts';
import { checkAvailability, getLocation } from '../../../domain/laundry/availability.ts';
import { needsDryCleaning } from '../../../domain/laundry/care.ts';
import { planDrying } from '../../../domain/laundry/dryer.ts';
import { getLoad, LOADS, type LoadKey } from '../../../domain/laundry/loads.ts';
import { getWashEnd, getWashStart } from '../../../domain/laundry/wash-time.ts';
import { formatSetting } from '../../../domain/laundry/wash-words.ts';
import { sortIntoWashes } from '../../../domain/laundry/washes.ts';
import { getRunningOut } from '../../../domain/planning/running-out.ts';
import { getWashTasks, type WashTask } from '../../../domain/planning/wash-tasks.ts';
import { listOf } from '../../../domain/text.ts';
import {
  addDays,
  formatClock,
  getDaysBetween,
  getLocalDate,
  HOUR,
  toDayKey,
} from '../../../domain/time.ts';
import type { Item, State } from '../../../domain/types.ts';
import type { NewNotice } from '../notifications/notifications.ts';

import { formatDay, formatItems, getItemName, getPronoun } from './reminder-words.ts';

export type Reminder = NewNotice & { push?: boolean };

export const getEveningBefore = (time: number, hour: number) => {
  const evening = getLocalDate(addDays(time, -1));
  evening.setHours(Math.max(8, Math.min(21, hour)), 0, 0, 0);
  return evening.getTime();
};

export function remindOfPlans(state: State): Reminder[] {
  const hasLaundry =
    state.items.some(item => item.status === 'basket') || state.day.some(outing => outing.end);
  if (!hasLaundry) {
    return [];
  }

  const daysAhead = state.settings.washDays.length ? 9 : 6;

  return getWashTasks(state, daysAhead).flatMap(task => {
    const forCleaner = task.items.filter(needsDryCleaning);
    const forMachine = task.items.filter(item => !needsDryCleaning(item));

    return [
      getCleanerReminder(state, task, forCleaner),
      getWashReminder(state, task, forMachine),
    ].filter(reminder => reminder !== null);
  });
}

const getDeadline = ({ now, settings }: State, task: WashTask, items: Item[]) =>
  Math.min(
    ...items.map(
      item =>
        checkAvailability({ ...item, status: 'basket' }, task.at, now, settings).by ?? task.by,
    ),
  );

const getTaskKey = (task: WashTask) => `${task.link}|${task.title}|${task.at}`;

const isLastCall = (task: WashTask, deadline: number, now: number) =>
  task.must && now >= deadline - 2 * HOUR;

const getReasonFor = (task: WashTask, items: Item[], now: number) =>
  task.must
    ? `You need ${getPronoun(items)} for ${task.title} ${formatDay(task.at, now)}.`
    : `The best pick for ${task.title} ${formatDay(task.at, now)}.`;

const withNames = (items: Item[], reason: string) =>
  items.length > 2 ? `${capitalise(listOf(items.map(getItemName)))}. ${reason}` : reason;

function getCleanerReminder(state: State, task: WashTask, items: Item[]): Reminder | null {
  const { now, settings } = state;
  const deadline = getDeadline(state, task, items);
  if (!items.length || deadline <= now) {
    return null;
  }

  const reminder = {
    kind: 'wash' as const,
    link: '#laundry',
    due: deadline,
    push: true,
    body: withNames(items, getReasonFor(task, items, now)),
  };

  if (isLastCall(task, deadline, now)) {
    return {
      ...reminder,
      key: `clean2:${getTaskKey(task)}`,
      title: `Take ${formatItems(items)} to the cleaner by ${formatClock(deadline)}`,
    };
  }

  if (now < getEveningBefore(deadline, settings.notifyAt)) {
    return null;
  }

  const isTooLateToday = getDaysBetween(now, deadline) > 0 && getLocalDate(now).getHours() >= 17;

  return {
    ...reminder,
    key: `clean1:${getTaskKey(task)}`,
    title: `Take ${formatItems(items)} to the cleaner ${isTooLateToday ? 'tomorrow' : 'today'}`,
  };
}

function getWashReminder(state: State, task: WashTask, items: Item[]): Reminder | null {
  const { now, settings } = state;
  const deadline = getDeadline(state, task, items);
  if (!items.length || deadline <= now) {
    return null;
  }

  const reason = getReasonFor(task, items, now);
  const reminder = { kind: 'wash' as const, link: '#laundry', due: deadline, push: true };

  if (isLastCall(task, deadline, now)) {
    const names = items.length > 2 ? listOf(items.map(getItemName)) : formatItems(items);

    return {
      ...reminder,
      key: `wash2:${getTaskKey(task)}`,
      title: `Start the wash by ${formatClock(deadline)}`,
      body: `${capitalise(names)}. ${reason}${whatToSelect(state, items)}`,
    };
  }

  const askFrom =
    getWashStart(deadline, now, settings.washDays) ?? getEveningBefore(deadline, settings.notifyAt);
  if (now < askFrom) {
    return null;
  }

  return {
    ...reminder,
    key: `wash1:${getTaskKey(task)}`,
    title: `Wash ${formatItems(items)} today`,
    body: withNames(items, reason) + whatToSelect(state, items),
  };
}

function whatToSelect({ machine, settings }: State, items: Item[]) {
  const loads = machine ? sortIntoWashes(items, machine, settings) : [];
  return loads.length === 1 && loads[0].set ? ` ${formatSetting(loads[0])}.` : '';
}

export function remindOfLastClean(state: State): Reminder[] {
  const { now, settings } = state;

  return getRunningOut(state).flatMap(({ id, left, one, many, items }) => {
    const said = state.notices.find(({ key }) => key.startsWith(`last:${id}:`));
    if (!said && getLocalDate(now).getHours() < Math.min(21, settings.notifyAt)) {
      return [];
    }

    return [
      {
        key: said?.key ?? `last:${id}:${toDayKey(now)}`,
        kind: 'wash' as const,
        title: left ? `One clean ${one} left` : `No clean ${many} left`,
        body: `${items.length} are in the laundry.${whatToSelect(state, items)}`,
        link: '#laundry',
        push: true,
      },
    ];
  });
}

const FORGOTTEN_AFTER = 3 * HOUR;

export function remindOfWetLoads(state: State): Reminder[] {
  const loads = Map.groupBy(
    state.items.filter(item => item.status === 'washing' && !needsDryCleaning(item)),
    item => item.load ?? String(item.washAt),
  );

  return [...loads].flatMap(([id, items]) => {
    const { now, settings } = state;
    const end = getWashEnd(items[0], now);
    const isDone =
      state.emptied?.includes(id) || getLocation(items[0], now, settings).k !== 'drying';
    if (isDone || now - end > 10 * HOUR) {
      return [];
    }

    const isForgotten = now - end >= FORGOTTEN_AFTER;
    const { tumble, hang, flat } = planDrying(items, settings);
    const usesDryer = tumble.length > 0;
    const notForDryer = [...hang, ...flat];
    const hangTheRest = usesDryer && notForDryer.length ? ` Hang ${formatItems(notForDryer)}.` : '';
    const title = getDryingTitle(items, usesDryer);
    const body = `The wash finished at ${formatClock(end)}.${hangTheRest}`;
    const reminder = { kind: 'wash' as const, link: '#laundry', push: true };

    return isForgotten
      ? [
          {
            ...reminder,
            key: `hang2:${id}`,
            title: 'The wash is still in the machine',
            body: `${title}. ${body}`,
          },
        ]
      : [{ ...reminder, key: `hang:${id}`, title, body }];
  });
}

function getDryingTitle(items: Item[], usesDryer: boolean) {
  const kinds = new Set(items.map(getLoad));
  const onlyKind = kinds.size === 1 ? [...kinds][0] : null;

  if (usesDryer) {
    return `Move ${loadName(onlyKind)} to the dryer`;
  }

  return onlyKind === 'wool' ? 'Lay the wool out to dry' : `Hang up ${loadName(onlyKind)}`;
}

function loadName(kind: LoadKey | null) {
  if (!kind) {
    return 'the washing';
  }

  return kind === 'hand' ? 'the hand wash' : 'the ' + LOADS[kind].name.toLowerCase();
}

const KILOS: Partial<Record<Item['type'], number>> = {
  tee: 0.18,
  shirt: 0.25,
  polo: 0.22,
  roll: 0.3,
  knit: 0.45,
  cardigan: 0.5,
  hoodie: 0.6,
  overshirt: 0.6,
  jeans: 0.75,
  chinos: 0.5,
  trousers: 0.5,
  sweats: 0.5,
  dress: 0.4,
  jumpsuit: 0.5,
  shorts: 0.25,
  skirt: 0.3,
  sleepwear: 0.4,
  coat: 1.6,
  jacket: 0.9,
  shell: 0.5,
};

const getKilos = (item: Item) => KILOS[item.type] ?? 0.2;

export function remindOfFullBasket(state: State, usualDay?: number | null): Reminder[] {
  const { now, settings } = state;
  const hasWashDays = settings.washDays.length > 0;
  const washDays = hasWashDays ? settings.washDays : [usualDay];
  const today = getLocalDate(now);
  if (!washDays.includes(today.getDay()) || today.getHours() < 9 || today.getHours() >= 20) {
    return [];
  }

  const kind = getHeaviestFullLoad(state.items);
  if (!kind) {
    return [];
  }

  const count = state.items.filter(
    item => item.status === 'basket' && getLoad(item) === kind,
  ).length;

  return [
    {
      key: `basket:${toDayKey(now)}`,
      kind: 'wash',
      title: `${LOADS[kind].name} make a full load`,
      body: `${count} things in the basket, and today is ${hasWashDays ? 'a' : 'your usual'} wash day.`,
      link: '#laundry',
      push: true,
    },
  ];
}

function getHeaviestFullLoad(items: Item[]): LoadKey | undefined {
  const kilosByKind = new Map<LoadKey, number>();

  for (const item of items) {
    if (item.status === 'basket' && !needsDryCleaning(item)) {
      const kind = getLoad(item);
      kilosByKind.set(kind, (kilosByKind.get(kind) ?? 0) + getKilos(item));
    }
  }

  const full = [...kilosByKind].filter(
    ([kind, kilos]) => kind !== 'hand' && kilos >= (kind === 'wool' ? 1.5 : 3),
  );

  return full.sort(([, one], [, other]) => other - one)[0]?.[0];
}
