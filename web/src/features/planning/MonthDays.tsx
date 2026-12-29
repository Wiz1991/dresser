import { getLocalDate } from '../../../../domain/time.ts';
import type { State } from '../../../../domain/types.ts';
import { OutfitPicture } from '../../components/outfit/OutfitPicture.tsx';
import { Stage } from '../../components/stage/OutfitStage.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';
import { countDaysBefore } from './month.ts';
import type { WeekDay } from './use-week.ts';
import { formatWeekDate } from './WeekDays.tsx';
import { type DayOutfit, isToday } from './week.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const chooseOutfit = (outfits: DayOutfit[]) =>
  outfits.find(outfit => outfit.items.length > 0 && !outfit.isHome) ??
  outfits.find(outfit => outfit.items.length > 0);

interface MonthDayProps {
  weekDay: WeekDay;
  state: State;
  isShown: boolean;
  onOpen: () => void;
}

function MonthDay({ weekDay: { day, outfits }, state, isShown, onOpen }: MonthDayProps) {
  const isNow = isToday(day, state.now);
  const isAhead = !isNow && day > state.now;
  const outfit = chooseOutfit(outfits);
  const isPlanned = !!outfit && ['plan', 'trip'].includes(outfit.kind);
  const isFree = !outfits.length && isAhead;

  return (
    <li
      aria-current={isNow ? 'date' : undefined}
      className={cn('min-w-0', isShown && 'rounded-md bg-foreground/8')}
    >
      <button
        type="button"
        aria-label={[formatWeekDate(day), ...outfits.map(({ title }) => title)].join(', ')}
        onClick={onOpen}
        className="grid h-22 w-full press-row grid-rows-[20px_minmax(0,1fr)] place-items-center gap-0.5 pt-1 text-[13px] tabular-nums lg:h-32"
      >
        <span className={cn(isNow && 'rounded-sm bg-foreground px-1.5 text-background')}>
          {getLocalDate(day).getDate()}
        </span>
        {outfit && (
          <OutfitPicture
            items={outfit.items}
            pictureWidth={160}
            className={cn('size-full', isPlanned && 'opacity-50')}
          />
        )}
        {isFree && <Icon name="plus" size={16} />}
      </button>
    </li>
  );
}

interface MonthDaysProps {
  days: WeekDay[];
  state: State;
  shownDay?: number;
  onOpen: (day: number) => void;
}

export const MonthDays = ({ days, state, shownDay, onOpen }: MonthDaysProps) => (
  <Stage className="px-2 py-2 lg:px-4">
    <div
      aria-hidden="true"
      className="grid grid-cols-7 pb-1 text-center text-[13px] text-muted-foreground"
    >
      {WEEKDAYS.map(name => (
        <span key={name}>{name}</span>
      ))}
    </div>
    <ol aria-label="Month" className="grid grid-cols-7 gap-y-1">
      {Array.from({ length: countDaysBefore(days[0].day) }, (_, index) => (
        <li key={index} aria-hidden="true" />
      ))}
      {days.map(weekDay => (
        <MonthDay
          key={weekDay.day}
          weekDay={weekDay}
          state={state}
          isShown={weekDay.day === shownDay}
          onOpen={() => onOpen(weekDay.day)}
        />
      ))}
    </ol>
  </Stage>
);
