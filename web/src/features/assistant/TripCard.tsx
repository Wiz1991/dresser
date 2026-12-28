import { useMemo, useState } from 'react';
import { getStatusAfterWearing } from '../../../../domain/clothes/cloth.ts';
import { capitalise, getShortName } from '../../../../domain/clothes/names.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import type { TripDay } from '../../../../domain/planning/packing.ts';
import { getTripWashDays } from '../../../../domain/planning/trip-rules.ts';
import { planTripOutfits } from '../../../../domain/planning/trips.ts';
import { DAY } from '../../../../domain/time.ts';
import type { Item, Trip } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { useApp } from '../../lib/store.tsx';
import { formatCount as count, formatFullDate } from '../../lib/words.ts';
import { GarmentStrip } from '../planning/GarmentStrip.tsx';
import { describeWashBy, formatDateSpan } from '../planning/plan-words.ts';
import { TripDayWeather } from '../planning/TripDayWeather.tsx';
import { describeTripWeather, nameTripDay } from '../planning/trip-words.ts';
import { CardLink, LabelledNote, NoOutfit } from './CardParts.tsx';

const DAYS_SHOWN = 7;

/** "8° to 14° · Hand luggage · Washing on Thu". */
function describeTrip(trip: Trip) {
  const washDays = getTripWashDays(trip).map(
    day => formatFullDate(trip.from + day * DAY).split(' ')[0],
  );
  return [
    describeTripWeather(trip),
    trip.how?.bag === 'hand' && 'Hand luggage',
    washDays.length > 0 && `Washing on ${washDays.join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function TripCard({ id }: { id: string }) {
  const { state: state } = useApp();
  const trip = state.trips.find(other => other.id === id);
  const packing = useMemo(() => trip && planTripOutfits(state, trip), [state, trip]);
  if (!trip || !packing) {
    return null;
  }
  return (
    <section aria-label={trip.place} className="rounded-lg border">
      <CardLink
        href={`#trip-${trip.id}`}
        title={trip.place}
        lines={[formatDateSpan(trip.from, trip.days), describeTrip(trip)]}
      />
      <TripDays trip={trip} days={packing.days} />
      <PackingNotes packing={packing} />
    </section>
  );
}

/** The first days. The rest comes with a tap, unless it is only one more. */
function TripDays({ trip, days }: { trip: Trip; days: TripDay[] }) {
  const [isAllShown, setIsAllShown] = useState(false);
  const isLong = days.length > DAYS_SHOWN + 1;
  const shown = isAllShown || !isLong ? days : days.slice(0, DAYS_SHOWN);
  const moreCount = days.length - shown.length;
  return (
    <>
      <ul className="divide-y border-t">
        {shown.map(day => (
          <li key={day.d} className="grid gap-2 px-4 py-3">
            <span className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <LabelledNote label={formatFullDate(day.at)}>{nameTripDay(trip, day)}</LabelledNote>
              </span>
              <TripDayWeather trip={trip} day={day.d} />
            </span>
            {day.outfit ? <GarmentStrip items={getPieces(day.outfit.o)} isRow /> : <NoOutfit />}
          </li>
        ))}
      </ul>
      {moreCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full rounded-none border-t font-normal"
          onClick={() => setIsAllShown(true)}
        >
          {count(moreCount, 'more day')}
        </Button>
      )}
    </>
  );
}

/** What is worn more than once, what is not fresh, and what has to be washed before. */
function PackingNotes({ packing }: { packing: ReturnType<typeof planTripOutfits> }) {
  const { list, worn, stale, wash, by: deadline } = packing;
  const wornAgain = list.filter(
    item => worn[item.id] > 1 && getStatusAfterWearing(item) !== 'wardrobe',
  );
  const notFresh = [...new Set(stale.map(({ item }) => item))];
  if (!wornAgain.length && !notFresh.length && !wash.length) {
    return null;
  }
  const describeWorn = (item: Item) => `${getShortName(item)} ${count(worn[item.id], 'day')}`;
  return (
    <div className="grid gap-1 border-t px-4 py-3 text-[13px]">
      {wornAgain.length > 0 && (
        <p>
          <LabelledNote label="Worn again">{wornAgain.map(describeWorn).join(', ')}</LabelledNote>
        </p>
      )}
      {notFresh.length > 0 && (
        <p className="text-warn">Not fresh: {notFresh.map(getShortName).join(', ')}</p>
      )}
      {wash.length > 0 && (
        <p>
          <LabelledNote label={capitalise(describeWashBy(wash[0].i, deadline!))}>
            {wash.map(({ i: item }) => getShortName(item)).join(', ')}
          </LabelledNote>
        </p>
      )}
    </div>
  );
}
