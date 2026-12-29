import { type ReactNode, useEffect } from 'react';
import { capitalise } from '../../../../domain/clothes/names.ts';
import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import type { Planned } from '../../../../domain/planning/planned-use.ts';
import { isTripOver } from '../../../../domain/planning/trip-rules.ts';
import { type Item, type Outing, type Trip } from '../../../../domain/types.ts';
import { GarmentPile } from '../../components/outfit/GarmentPile.tsx';
import { OutfitThumb } from '../../components/outfit/OutfitPicture.tsx';
import { Page } from '../../components/Page.tsx';
import type { StagePiece } from '../../components/stage/OutfitStage.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { SheetInPlace } from '../../components/ui/Sheet.tsx';
import { MovingList, Reveal } from '../../lib/motion/moving.tsx';
import { useApp } from '../../lib/store.tsx';
import { useWide } from '../../lib/use-is-wide.ts';
import { formatCount, formatFullDate, formatTimeOfDay } from '../../lib/words.ts';
import { FirstOutfit } from '../first-outfit/FirstOutfit.tsx';
import { isStarting } from '../first-outfit/places.ts';
import { describeTripEnd, finishTrip } from '../planning/current-trip.ts';
import { HomeClothesSheet } from '../wardrobe/HomeClothesSheet.tsx';
import { HomePieceSheet } from '../wardrobe/HomePieceSheet.tsx';
import { SwapSheet } from '../wardrobe/SwapSheet.tsx';
import { ChooseTown, WeatherNow } from '../weather/WeatherNow.tsx';
import { BackHomeSheet } from './BackHomeSheet.tsx';
import { NEXT_NAME, NextLinkName, NextRow, QuietRow } from './NextRow.tsx';
import { NextWash } from './NextWash.tsx';
import { hasOutfitButtons, OutfitButtons } from './OutfitButtons.tsx';
import { showWhatIsOn } from './suggestion-session.ts';
import { PieceList, TodayStage, useTodayPieces } from './TodayClothes.tsx';
import { listToPutAway } from './use-sorting.ts';
import { type OpenPanel, type Today, useToday } from './use-today.ts';

interface NextPlanProps {
  coming: Planned[];
  shownId?: string;
}

function NextPlan({ coming, shownId }: NextPlanProps) {
  const { state } = useApp();
  const isSeen = (id: string) => id === shownId || state.day.some(({ planId }) => planId === id);
  const [plan, planAfter] = coming
    .filter(({ plan: { id, at } }) => at > state.now && !isSeen(id))
    .sort((one, other) => one.plan.at - other.plan.at);
  const [trip] = state.trips
    .filter(({ state: stage, from }) => (stage ?? 'planned') === 'planned' && from > state.now)
    .sort((one, other) => one.from - other.from);

  if (plan && (!trip || plan.plan.at <= trip.from)) {
    return (
      <NextEvent
        href={`#plan-${encodeURIComponent(plan.plan.id)}`}
        name={capitalise(plan.plan.title)}
        when={describePlanTime(plan, planAfter)}
        items={plan.pick ? getPieces(plan.pick.o) : []}
      />
    );
  }

  return trip ? (
    <NextEvent
      href={`#trip-${trip.id}`}
      name={trip.place}
      when={describeTripTime(trip)}
      items={[]}
    />
  ) : (
    <QuietRow href="#plan" name="Plan" line="Nothing planned" />
  );
}

function LeftTrip() {
  const { state, submitChange } = useApp();
  const trip = state.trips.find(({ state: stage }) => stage === 'away');
  if (!trip) {
    return null;
  }

  const words = (
    <a href={`#trip-${encodeURIComponent(trip.id)}`} className="group block no-underline">
      <NextLinkName className="[overflow-wrap:anywhere]">{trip.place}</NextLinkName>
      <span className="text-muted-foreground">{describeTripEnd(trip, state.now)}</span>
    </a>
  );

  const packed = state.items.filter(
    ({ id, status }) => status === 'packed' && trip.packed.includes(id),
  );

  return (
    <li className="py-4">
      <NextRow
        words={words}
        picture={packed.length > 0 && <GarmentPile items={packed} className="h-20 w-21" max={2} />}
      >
        {isTripOver(trip, state.now) && (
          <Button variant="outline" onClick={() => finishTrip(submitChange, trip, packed)}>
            <Icon name="house" />
            Finish trip
          </Button>
        )}
      </NextRow>
    </li>
  );
}

function describePlanTime({ plan }: Planned, planAfter?: Planned) {
  const when = `${formatFullDate(plan.at)} ${formatTimeOfDay(plan.at)}`;
  const isSameDay = planAfter && formatFullDate(planAfter.plan.at) === formatFullDate(plan.at);

  return isSameDay
    ? `${when}, then ${capitalise(planAfter.plan.title)} ${formatTimeOfDay(planAfter.plan.at)}`
    : when;
}

const describeTripTime = (trip: Trip) =>
  `${formatFullDate(trip.from)}, ${formatCount(trip.days, 'day')}`;

interface NextEventProps {
  href: string;
  name: string;
  when: string;
  items: Item[];
}

function NextEvent({ href, name, when, items }: NextEventProps) {
  const words = (
    <>
      <NextLinkName className="[overflow-wrap:anywhere]">{name}</NextLinkName>
      <span className="text-muted-foreground">{when}</span>
    </>
  );

  return (
    <li>
      <a href={href} className="group block py-4 no-underline">
        <NextRow
          words={words}
          picture={items.length > 0 && <OutfitThumb items={items} className="h-22 w-18" />}
        />
      </a>
    </li>
  );
}

const NextList = ({ today }: { today: Today }) => (
  <MovingList className="divide-y border-y" aria-label="Next">
    {today.left.map(outing => (
      <OutfitToPutAway key={outing.id} outing={outing} onOpen={() => today.openBackHome(outing)} />
    ))}
    <NextWash coming={today.suggestion.coming} />
    <LeftTrip />
    <NextPlan coming={today.suggestion.coming} shownId={today.shownPlanId} />
  </MovingList>
);

function OutfitToPutAway({ outing, onOpen }: { outing: Outing; onOpen: () => void }) {
  const { state, getItem } = useApp();
  const items = listToPutAway(outing, state.day)
    .map(getItem)
    .filter(item => !!item);

  const words = (
    <>
      <span className={NEXT_NAME}>{OCCASION_INFO[outing.occ].label}</span>
      <span className="text-muted-foreground">
        {formatTimeOfDay(outing.at)} – {formatTimeOfDay(outing.end!)}
      </span>
    </>
  );

  return (
    <li className="py-4">
      <NextRow words={words} picture={<OutfitThumb items={items} className="h-22 w-18" />}>
        <Button variant="outline" onClick={onOpen}>
          <Icon name="ok" />
          Put away
        </Button>
      </NextRow>
    </li>
  );
}

function FirstDay() {
  const { state } = useApp();
  const today = useToday();

  return (
    <Page>
      <h1 className="sr-only">Today</h1>
      <FirstOutfit className="-mt-4 lg:mt-0" />
      <div className="mt-6 max-w-md empty:hidden">
        <TodayWeather isWide={useWide()} />
      </div>
      {state.items.length > 0 && (
        <div className="mt-6 max-w-md">
          <NextList today={today} />
        </div>
      )}
    </Page>
  );
}

function TodayPanel({ panel, today }: { panel: OpenPanel; today: Today }) {
  const { suggestion, close } = today;

  if (panel.kind === 'back-home') {
    return (
      <BackHomeSheet
        key={panel.outing.id}
        outing={panel.outing}
        close={close}
        onSaved={() => showWhatIsOn(suggestion.session)}
      />
    );
  }

  if (panel.kind === 'home-piece') {
    return <HomePieceSheet key={panel.item?.id} current={panel.item} close={close} />;
  }

  return (
    <SwapSheet
      key={panel.place}
      place={panel.place}
      outfit={panel.outfit}
      context={panel.context}
      items={suggestion.items}
      planned={panel.planned}
      onPick={panel.onPick}
      close={close}
    />
  );
}

function TodayWeather({ isWide }: { isWide?: boolean }) {
  const { state } = useApp();
  if (state.forecast) {
    return isWide ? <WeatherNow forecast={state.forecast} now={state.now} /> : null;
  }

  return state.settings.place ? null : <ChooseTown />;
}

const HOME_SHORTCUT = 'home';

export function TodayScreen({ id }: { id: string }) {
  const { state, submitChange } = useApp();

  useEffect(() => {
    if (id === HOME_SHORTCUT) {
      submitChange('POST', state.wearing ? '/api/return' : '/api/home', {}, 'At home');
      location.replace('#today');
    }
  }, [id]);

  return isStarting(state) ? <FirstDay /> : <TodayPage />;
}

function TodayPage() {
  const today = useToday();
  const pieces = useTodayPieces(today);
  const isWide = useWide();
  const Columns = isWide ? TwoColumns : OneColumn;

  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-3 pb-3 lg:px-8 lg:pt-5 lg:pb-16">
      <h1 className="sr-only">Today</h1>
      <Columns today={today} pieces={pieces} />
      {today.isChoosingHomeClothes && <HomeClothesSheet close={today.close} />}
    </div>
  );
}

interface ColumnsProps {
  today: Today;
  pieces: StagePiece[];
}

const TwoColumns = ({ today, pieces }: ColumnsProps) => (
  <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-10">
    <div className="grid gap-4">
      <TodayStage today={today} pieces={pieces} />
    </div>
    <div className="grid gap-4">
      {today.panel ? (
        <SheetInPlace value={true}>
          <TodayPanel panel={today.panel} today={today} />
        </SheetInPlace>
      ) : (
        <>
          <TodayWeather isWide />
          <PieceList today={today} pieces={pieces} />
          {hasOutfitButtons(today) && (
            <div className="flex gap-2">
              <OutfitButtons today={today} />
            </div>
          )}
          <NextList today={today} />
        </>
      )}
    </div>
  </div>
);

function OneColumn({ today, pieces }: ColumnsProps) {
  const { panel } = today;
  const isPicking = !!panel && panel.kind !== 'back-home';

  return (
    <>
      <div className="mb-6 empty:hidden">
        <TodayWeather />
      </div>
      <TodayStage today={today} pieces={pieces} />
      <Reveal className="mt-3">
        {isPicking ? (
          <SheetInPlace value={true}>
            <TodayPanel panel={panel} today={today} />
          </SheetInPlace>
        ) : (
          <PieceList today={today} pieces={pieces} />
        )}
      </Reveal>
      <div className="mt-5">
        <NextList today={today} />
      </div>
      {hasOutfitButtons(today) && (
        <Dock>
          <OutfitButtons today={today} />
        </Dock>
      )}
      {panel?.kind === 'back-home' && <TodayPanel panel={panel} today={today} />}
    </>
  );
}

const Dock = ({ children }: { children: ReactNode }) => (
  <div
    id="dock"
    className="sticky bottom-[calc(54px+env(safe-area-inset-bottom,0px))] max-[19rem]:static max-[19rem]:mb-0 z-10 -mx-4 mt-6 -mb-[calc(4.5rem-54px+.75rem)] flex flex-wrap gap-2 border-t bg-background px-4 py-2.5 lg:bottom-0"
  >
    {children}
  </div>
);
