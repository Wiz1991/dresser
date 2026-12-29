import { useMemo } from 'react';
import { addDays, getLocalDate } from '../../../../domain/time.ts';
import type { State, Trip } from '../../../../domain/types.ts';
import { Page } from '../../components/Page.tsx';
import { HeaderAction, ScreenHeader } from '../../components/ScreenHeader.tsx';
import { SIDE_COLUMN, TWO_COLUMNS } from '../../components/SidePanel.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { Chip } from '../../components/ui/SegmentedControl.tsx';
import { MovingList, Passing } from '../../lib/motion/moving.tsx';
import { useApp } from '../../lib/store.tsx';
import { useWide } from '../../lib/use-is-wide.ts';
import { isSwitchedOff } from '../../lib/words.ts';
import { openAssistant } from '../assistant/assistant-store.ts';
import { describeTripEnd } from './current-trip.ts';
import { DayPanel } from './DayPanel.tsx';
import { MonthDays } from './MonthDays.tsx';
import { MonthUse } from './MonthUse.tsx';
import { describeWashBy, formatDateSpan, isDueSoon } from './plan-words.ts';
import { getSuitcase } from './suitcase.ts';
import { useWeek, type Week } from './use-week.ts';
import { formatWeekDate, WeekDays } from './WeekDays.tsx';
import { findChosenOutfit, formatWeek, isToday } from './week.ts';

const startTrip = () => openAssistant({ text: 'Trip to ' });

const formatMonth = (day: number) =>
  getLocalDate(day).toLocaleDateString('en-GB', { month: 'long' });

const LABELS = {
  week: { back: 'Week before', next: 'Next week' },
  month: { back: 'Month before', next: 'Next month' },
};

function SpanSwitch({ week }: { week: Week }) {
  const { state } = useApp();

  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5 pb-3">
      <Chip isOn={week.span === 'week'} onClick={() => week.show('week')}>
        Week
      </Chip>
      <Chip isOn={week.span === 'month'} onClick={() => week.show('month')}>
        Month
      </Chip>
      {!isSwitchedOff(state, 'assistant') && (
        <Button
          variant="outline"
          size="sm"
          className="ml-auto font-normal min-[22.5rem]:hidden"
          onClick={startTrip}
        >
          <Icon name="luggage" size={18} />
          Trip
        </Button>
      )}
    </div>
  );
}

const WeekArrows = ({ week }: { week: Week }) => (
  <>
    <IconButton
      icon="back"
      label={LABELS[week.span].back}
      className="-ml-3 shrink-0"
      disabled={!week.canGoBack}
      onClick={() => week.moveBy(-1)}
    />
    <h1
      className="min-w-[128px] max-[19rem]:min-w-0 text-center text-base font-medium tabular-nums max-[19rem]:text-[18px]"
      aria-live="polite"
    >
      {week.span === 'week'
        ? formatWeek(week.days.map(({ day }) => day))
        : formatMonth(week.days[0].day)}
    </h1>
    <IconButton
      icon="next"
      label={LABELS[week.span].next}
      className="mr-auto shrink-0"
      disabled={!week.canGoOn}
      onClick={() => week.moveBy(1)}
    />
  </>
);

function WeekHeader({ week }: { week: Week }) {
  const { state } = useApp();

  return (
    <ScreenHeader>
      <WeekArrows week={week} />
      {!isSwitchedOff(state, 'assistant') && (
        <HeaderAction
          icon="luggage"
          label="Trip"
          className="max-[22.49rem]:hidden"
          onClick={startTrip}
        />
      )}
      <HeaderAction icon="plus" label="Plan" onClick={week.addPlan} />
    </ScreenHeader>
  );
}

function describeProgress(trip: Trip, state: State) {
  if (trip.state === 'done') {
    return '';
  }
  if (trip.state === 'away') {
    return describeTripEnd(trip, state.now);
  }

  const { tickedCount, totalCount, loads } = getSuitcase(state, trip);
  const [next] = loads;
  if (next && isDueSoon(next.by, state.now)) {
    return describeWashBy(next.wash.items[0], next.by);
  }

  return `${tickedCount} of ${totalCount} packed`;
}

function TripLinks({ trips, state }: { trips: Trip[]; state: State }) {
  return (
    <MovingList aria-label="Trips" className="divide-y border-t">
      {trips.map(trip => (
        <li key={trip.id}>
          <a
            href={'#trip-' + encodeURIComponent(trip.id)}
            className="flex min-h-14 press-row items-center gap-3 text-sm no-underline max-[19rem]:flex-wrap max-[19rem]:py-3"
          >
            <span className="font-medium">{trip.place}</span>
            <span className="mr-auto truncate text-muted-foreground">
              {formatDateSpan(trip.from, trip.days)}
            </span>
            <span className="shrink-0 text-muted-foreground">{describeProgress(trip, state)}</span>
            <Icon name="next" size={18} />
          </a>
        </li>
      ))}
    </MovingList>
  );
}

const getEnd = (trip: Trip) => addDays(trip.from, trip.days);

const isOver = (trip: Trip, now: number) =>
  trip.state === 'done' || (trip.state !== 'away' && getEnd(trip) <= now);

function listTrips(trips: Trip[], { days, state, isPast }: Week) {
  const [first, last] = [days[0].day, days.at(-1)!.day];
  const isInWeek = (trip: Trip) => trip.from <= last && getEnd(trip) > first;

  return trips
    .filter(trip => (isPast ? isInWeek(trip) : !isOver(trip, state.now)))
    .sort((one, other) => one.from - other.from);
}

function findShownDay(
  days: Week['days'],
  state: State,
  openDay: number | undefined,
  isWide: boolean,
) {
  const opened = days.find(({ day }) => day === openDay);
  if (opened || !isWide) {
    return opened;
  }

  return days.find(({ day }) => isToday(day, state.now)) ?? days[0];
}

const NothingToPlan = () => (
  <Page>
    <h1 className="sr-only">Plan</h1>
    <EmptyState title="No clothes yet" drawing="hangers">
      <p className="max-w-xs text-[15px] text-muted-foreground">
        With a few pieces added, you can choose outfits for the week and pack for trips here.
      </p>
      <Button href="#add">
        <Icon name="plus" />
        Add clothes
      </Button>
    </EmptyState>
  </Page>
);

export function PlanScreen({ id }: { id: string }) {
  const { state: saved } = useApp();
  const isWide = useWide();
  const week = useWeek(id);
  const { state, days, open, setOpen } = week;
  const shown = findShownDay(days, state, open?.day, isWide);
  const chosen = shown && findChosenOutfit(shown.outfits, open?.key);
  const dayTimes = useMemo(() => days.map(({ day }) => day), [days]);
  const trips = listTrips(saved.trips, week);

  const hasPlans = saved.trips.length > 0 || days.some(({ outfits }) => outfits.length > 0);
  if (!saved.items.length && !hasPlans) {
    return <NothingToPlan />;
  }

  return (
    <Page>
      <div className={isWide ? TWO_COLUMNS : ''}>
        <WeekHeader week={week} />
        <div className="min-w-0">
          <h2 className="sr-only">{week.span === 'week' ? 'Week' : 'Month'}</h2>
          <SpanSwitch week={week} />
          <div className="-mx-4 overflow-x-clip px-4 lg:mx-0 lg:px-0">
            <Passing key={week.span} position={week.offset}>
              {week.span === 'week' ? (
                <WeekDays
                  days={days}
                  state={state}
                  isWide={isWide}
                  shownDay={shown?.day}
                  chosen={chosen}
                  onOpen={(day, key) => setOpen({ day, key })}
                />
              ) : (
                <MonthDays
                  days={days}
                  state={state}
                  shownDay={shown?.day}
                  onOpen={day => setOpen({ day, key: '' })}
                />
              )}
            </Passing>
          </div>
          {week.span === 'month' && <MonthUse state={state} days={dayTimes} />}
          {trips.length > 0 && <TripLinks trips={trips} state={state} />}
        </div>
        {shown && (
          <div className={isWide ? SIDE_COLUMN : ''}>
            <DayPanel
              key={shown.day + (open?.isAdding ? '+' : '')}
              day={shown.day}
              title={formatWeekDate(shown.day)}
              outfits={shown.outfits}
              open={chosen}
              onChoose={key => setOpen({ day: shown.day, key, isAdding: open?.isAdding })}
              onAddedElsewhere={week.openPlan}
              startsAdding={open?.isAdding}
              close={() => setOpen(null)}
            />
          </div>
        )}
      </div>
    </Page>
  );
}
