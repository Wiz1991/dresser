import { useEffect, useMemo, useState } from 'react';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { getUpcomingOutfits } from '../../../../domain/planning/timeline.ts';
import { DAY, getLocalDate } from '../../../../domain/time.ts';
import type { Plan, State, Trip } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';
import { findHomeOutfit } from '../today/home-outfit.ts';
import { countMonthsTo, getMonthDays } from './month.ts';
import { getSuitcase } from './suitcase.ts';
import { nameTripDay } from './trip-words.ts';
import { useLiveState, useNow } from './use-live-state.ts';
import {
  countWeeksTo,
  type DayOutfit,
  findOffset,
  getWeekDays,
  listOutfitsOn,
  type WeekSource,
} from './week.ts';

const FIRST_WEEK = -8;
const LAST_WEEK = 26;

export interface WeekDay {
  day: number;
  outfits: DayOutfit[];
}

interface OpenOutfit {
  day: number;
  key: string;
  isAdding?: boolean;
}

const listTripDays = (state: State, trip: Trip): ReturnType<WeekSource['tripDays']> =>
  getSuitcase(state, trip).packing.days.map(day => ({
    at: day.at,
    occ: day.occ,
    items: day.outfit ? getPieces(day.outfit.o) : [],
    what: nameTripDay(trip, day),
  }));

export type Span = 'week' | 'month';

const FIRST_MONTH = -1;
const LAST_MONTH = 6;

const listDays = { week: getWeekDays, month: getMonthDays };
const countSpansTo = { week: countWeeksTo, month: countMonthsTo };

function useDays(span: Span, offset: number): { state: State; days: WeekDay[] } {
  const now = useNow(30_000);
  const state = useLiveState(now);

  return useMemo(() => {
    const days = listDays[span](state.now, offset);
    const daysAhead = Math.ceil((days.at(-1)! - state.now) / DAY) + 1;

    const source: WeekSource = {
      state,
      upcoming: getUpcomingOutfits(state, Math.max(14, daysAhead)),
      home: findHomeOutfit(state).items,
      tripDays: trip => listTripDays(state, trip),
    };

    return { state, days: days.map(day => ({ day, outfits: listOutfitsOn(day, source) })) };
  }, [state, span, offset]);
}

export function useWeek(planId: string) {
  const { state: saved } = useApp();
  const [span, setSpan] = useState<Span>('week');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<OpenOutfit | null>(null);
  const { state, days } = useDays(span, offset);

  const openPlan = ({ id, at }: Plan) => {
    setSpan('week');
    const week = countWeeksTo(saved.now, at);
    setOffset(Math.min(LAST_WEEK, Math.max(FIRST_WEEK, week)));
    setOpen({ day: getLocalDate(at).setHours(12, 0, 0, 0), key: id });
  };

  useEffect(() => {
    const plan = saved.plans.find(({ id }) => id === planId);
    if (plan) {
      openPlan(plan);
    }
  }, [planId]);

  const planOffsets = saved.plans
    .filter(plan => !plan.hidden)
    .map(plan => countSpansTo[span](saved.now, plan.at));

  const [first, last] = span === 'week' ? [FIRST_WEEK, LAST_WEEK] : [FIRST_MONTH, LAST_MONTH];

  const show = (next: Span) => {
    const nextOffset = findOffset(
      days.map(({ day }) => day),
      state.now,
      countSpansTo[next],
    );

    const [from, to] = next === 'week' ? [FIRST_WEEK, LAST_WEEK] : [FIRST_MONTH, LAST_MONTH];
    setSpan(next);
    setOffset(Math.min(to, Math.max(from, nextOffset)));
    setOpen(null);
  };

  const moveBy = (count: number) => {
    setOffset(offset + count);
    setOpen(null);
  };

  const addPlan = () => {
    const freeDay = days.find(({ day, outfits }) => day > state.now && !outfits.length)?.day;
    const day = freeDay ?? listDays[span](state.now, Math.max(0, offset) + 1)[0];
    setOffset(countSpansTo[span](state.now, day));
    setOpen({ day, key: '', isAdding: true });
  };

  return {
    state,
    days,
    span,
    show,
    offset,
    isPast: offset < 0,
    canGoBack: offset > first,
    canGoOn: offset < Math.max(last, ...planOffsets),
    moveBy,
    addPlan,
    openPlan,
    open,
    setOpen,
  };
}

export type Week = ReturnType<typeof useWeek>;
