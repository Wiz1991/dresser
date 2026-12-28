// The few moments worth interrupting someone for. Runs every ten minutes; every notice is taken back as soon as it stops being true.

import { OCCASION_INFO } from '../../../domain/clothes/occasions.ts';
import { needsDryCleaning } from '../../../domain/laundry/care.ts';
import { getMostCommon } from '../../../domain/most-common.ts';
import { getOutfitName } from '../../../domain/outfits/outfit.ts';
import { suggestOutfit } from '../../../domain/outfits/suggest-outfit.ts';
import { getUpcomingOutfits } from '../../../domain/planning/timeline.ts';
import { isOnTrip, isTripOver } from '../../../domain/planning/trip-rules.ts';
import { planTripOutfits } from '../../../domain/planning/trips.ts';
import { getOutfitContext } from '../../../domain/planning/weather.ts';
import { DAY, formatClock, HOUR, toDayKey } from '../../../domain/time.ts';
import type { Item, Occasion, State, Trip } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { addNotice, isNight, removeNotice, sendWaiting } from '../notifications/notifications.ts';

import { formatDay } from './reminder-words.ts';
import {
  getEveningBefore,
  type Reminder,
  remindOfFullBasket,
  remindOfLastClean,
  remindOfPlans,
  remindOfWetLoads,
} from './wash-reminders.ts';

/** Everything that is true right now. Pure, so it can be asked about any moment. */
function reminders(
  state: State,
  options: {
    /** the day most washes are started on, while none is chosen */
    usualWashDay?: number | null;
  } = {},
): Reminder[] {
  const isAway = state.trips.some(trip => isOnTrip(trip, state.now));
  const aboutLaundry = isAway
    ? []
    : [
        ...remindOfPlans(state),
        ...remindOfLastClean(state),
        ...remindOfWetLoads(state),
        ...remindOfFullBasket(state, options.usualWashDay),
      ];
  const aboutPacking = state.trips.flatMap(trip => packingFor(state, trip) ?? []);
  const aboutComingBack = state.trips.flatMap(trip => comingBackFrom(state, trip) ?? []);
  const forTheMorning = isAway ? null : morningOutfit(state);
  return [
    ...aboutLaundry,
    ...aboutPacking,
    ...aboutComingBack,
    ...(forTheMorning ? [forTheMorning] : []),
  ];
}

/** The evening before a trip. */
function packingFor(state: State, trip: Trip): Reminder | null {
  const { now, settings } = state;
  const isPlanned = (trip.state ?? 'planned') === 'planned';
  if (!isPlanned || trip.from <= now || now < getEveningBefore(trip.from, settings.notifyAt)) {
    return null;
  }
  const { list } = planTripOutfits(state, trip);
  const packed = new Set(trip.packed);
  const left = list.filter(item => !packed.has(item.id)).length;
  if (!left) {
    return null;
  }
  const things = left === list.length ? `${left} things` : `${left} of ${list.length} things left`;
  const weather =
    trip.temp === undefined ? '' : `, ${Math.round(trip.temp)}° and ${trip.rain ? 'rain' : 'dry'}`;
  return {
    key: `pack:${trip.id}`,
    kind: 'trip',
    title: `Pack for ${trip.place}`,
    body: `${things}${weather}. You leave ${formatDay(trip.from, now)} at ${formatClock(trip.from)}.`,
    link: `#trip-${trip.id}`,
    due: trip.from,
    push: true,
  };
}

/** Until the trip is finished, its clothes count as packed and are missing at home. */
function comingBackFrom(state: State, trip: Trip): Reminder | null {
  const isPacked = (item: Item) => item.status === 'packed' && trip.packed.includes(item.id);
  const left = state.items.filter(isPacked).length;
  if (trip.state !== 'away' || !isTripOver(trip, state.now) || !left) {
    return null;
  }
  return {
    key: `back:${trip.id}`,
    kind: 'trip',
    title: `Back from ${trip.place}?`,
    body: `${left === 1 ? 'One piece is' : `${left} pieces are`} still packed. Finish the trip and they can be washed and worn again.`,
    link: `#trip-${trip.id}`,
    push: true,
  };
}

const MORNING_FROM = 7 * 60 + 30;
const MORNING_UNTIL = 11 * 60;
function morningOutfit(state: State): Reminder | null {
  const { now } = state;
  const today = new Date(now);
  const minute = today.getHours() * 60 + today.getMinutes();
  const isMorning = minute >= MORNING_FROM && minute < MORNING_UNTIL;
  if (!state.settings.morning || state.wearing || !isMorning) {
    return null;
  }
  const next = getUpcomingOutfits(state, 1).find(
    ({ plan }) => toDayKey(plan.at) === toDayKey(now) && plan.at > now,
  );
  const occasion = next?.plan.occ ?? usualOccasion(state) ?? 'casual';
  const pick = next
    ? next.pick
    : suggestOutfit(state.items, getOutfitContext(state, occasion), { n: 1 }).ready[0];
  if (!pick) {
    return null;
  }
  const weather = state.forecast ? getOutfitContext(state, occasion, next?.plan.at) : null;
  const reason = next
    ? `${next.plan.title} at ${formatClock(next.plan.at)}.`
    : `For ${OCCASION_INFO[occasion].label.toLowerCase()}.`;
  return {
    key: `morning:${toDayKey(now)}`,
    kind: 'plan',
    title: getOutfitName(pick.o),
    body: weather
      ? `${Math.round(weather.temp)}° and ${weather.rain ? 'rain' : 'dry'}. ${reason}`
      : reason,
    link: '#today',
    due: new Date(now).setHours(12, 0, 0, 0),
    push: true,
  };
}
/** What this weekday usually asks for. */
function usualOccasion({ log, now }: State): Occasion | undefined {
  const weekday = new Date(now).getDay();
  return getMostCommon(
    log.filter(({ at }) => new Date(at).getDay() === weekday).map(({ occ: occasion }) => occasion),
  );
}

/* ---------- running it ---------- */
const OUR_KEYS = /^(wash1|wash2|clean1|clean2|last|hang|hang2|basket|pack|back|morning):/;
/** Learn the usual wash day from the days washes were started. */
function learnWashDay({ store }: AppContext, state: State) {
  const history = store.getValue<{ days: number[]; last: string }>('washdays') ?? {
    days: [],
    last: '',
  };
  const lastWash = Math.max(
    0,
    ...state.items
      .filter(item => item.status === 'washing' && !needsDryCleaning(item))
      .map(item => item.washAt ?? 0),
  );
  if (lastWash && toDayKey(lastWash) > history.last) {
    history.days = [...history.days, new Date(lastWash).getDay()].slice(-10);
    history.last = toDayKey(lastWash);
    store.setValue('washdays', history);
  }
  const timesOn = (weekday: number) => history.days.filter(day => day === weekday).length;
  const favourite = [0, 1, 2, 3, 4, 5, 6].sort((one, other) => timesOn(other) - timesOn(one))[0];
  const isClear = history.days.length >= 4 && timesOn(favourite) >= history.days.length / 2;
  return isClear ? favourite : null;
}
/** `onlyTakeBack`: only take back what is no longer true, used right after a change. */
export async function updateReminders(context: AppContext, onlyTakeBack = false) {
  const state = context.store.getState('owner');
  const ours = state.notices.filter(notice => OUR_KEYS.test(notice.key));
  if (onlyTakeBack && !ours.length) {
    return;
  }
  const due = reminders(state, { usualWashDay: learnWashDay(context, state) });
  const dueKeys = new Set(due.map(reminder => reminder.key));
  for (const notice of ours) {
    if (!dueKeys.has(notice.key)) {
      removeNotice(context, notice.key);
    }
  }
  if (onlyTakeBack) {
    return;
  }
  for (const notice of state.notices) {
    const isOver = !!notice.due && notice.due < state.now - 12 * HOUR;
    const isOld = notice.at < state.now - 30 * DAY;
    if (!dueKeys.has(notice.key) && (isOver || isOld)) {
      removeNotice(context, notice.key); // anyone's old news
    }
  }
  if (!isNight(state.now)) {
    for (const { push, ...notice } of due.sort((one, other) => (one.due ?? 0) - (other.due ?? 0))) {
      await addNotice(context, notice, { push });
    }
  }
  await sendWaiting(context);
}
