// Which week Plan shows, everything in it, and which outfit of it is open.
import { useEffect, useMemo, useState } from 'react';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { getUpcomingOutfits } from '../../../../domain/planning/timeline.ts';
import { DAY } from '../../../../domain/time.ts';
import type { State, Trip } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';
import { findHomeOutfit } from '../today/home-outfit.ts';
import { getSuitcase } from './suitcase.ts';
import { nameTripDay } from './trip-words.ts';
import { useLiveState, useNow } from './use-live-state.ts';
import {
  countWeeksTo,
  type DayOutfit,
  getWeekDays,
  listOutfitsOn,
  type WeekSource,
} from './week.ts';

/** What was worn is kept for 60 days. */
const FIRST_WEEK = -8;
const LAST_WEEK = 26;

export interface WeekDay {
  day: number;
  outfits: DayOutfit[];
}
interface OpenOutfit {
  day: number;
  key: string;
  /** opened to add one */
  isAdding?: boolean;
}

const listTripDays = (state: State, trip: Trip): ReturnType<WeekSource['tripDays']> =>
  getSuitcase(state, trip).packing.days.map(day => ({
    at: day.at,
    occ: day.occ,
    items: day.outfit ? getPieces(day.outfit.o) : [],
    what: nameTripDay(trip, day),
  }));

/** Everything that is shown for one week. `offset`: how many weeks from this one. */
function useWeekDays(offset: number): { state: State; days: WeekDay[] } {
  const now = useNow(30_000);
  const state = useLiveState(now);
  return useMemo(() => {
    const days = getWeekDays(state.now, offset);
    const daysAhead = Math.ceil((days[6] - state.now) / DAY) + 1;
    const source: WeekSource = {
      state,
      upcoming: getUpcomingOutfits(state, Math.max(14, daysAhead)),
      home: findHomeOutfit(state).items,
      tripDays: trip => listTripDays(state, trip),
    };
    return { state, days: days.map(day => ({ day, outfits: listOutfitsOn(day, source) })) };
  }, [state, offset]);
}

/** `planId`: the plan the address asks for. */
export function useWeek(planId: string) {
  const { state: saved } = useApp();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<OpenOutfit | null>(null);
  const { state, days } = useWeekDays(offset);

  // #plan-<id> opens that outfit in its week
  useEffect(() => {
    const plan = saved.plans.find(({ id }) => id === planId);
    if (!plan) {
      return;
    }
    const week = countWeeksTo(saved.now, plan.at);
    setOffset(Math.min(LAST_WEEK, Math.max(FIRST_WEEK, week)));
    setOpen({ day: new Date(plan.at).setHours(12, 0, 0, 0), key: planId });
  }, [planId]);

  const planWeeks = saved.plans
    .filter(plan => !plan.hidden)
    .map(plan => countWeeksTo(saved.now, plan.at));
  const moveBy = (weeks: number) => {
    setOffset(offset + weeks);
    setOpen(null);
  };
  /** On the first free day of this week that is still to come, else on the first day after it. */
  const addPlan = () => {
    const freeDay = days.find(({ day, outfits }) => day > state.now && !outfits.length)?.day;
    const day = freeDay ?? getWeekDays(state.now, Math.max(0, offset) + 1)[0];
    setOffset(countWeeksTo(state.now, day));
    setOpen({ day, key: '', isAdding: true });
  };
  return {
    state,
    days,
    offset,
    isPastWeek: offset < 0,
    canGoBack: offset > FIRST_WEEK,
    canGoOn: offset < Math.max(LAST_WEEK, ...planWeeks),
    moveBy,
    addPlan,
    open,
    setOpen,
  };
}
export type Week = ReturnType<typeof useWeek>;
