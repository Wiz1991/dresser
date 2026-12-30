import { useState } from 'react';
import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { OCCASION_INFO, OCCASIONS } from '../../../../domain/clothes/occasions.ts';
import { createOutfit } from '../../../../domain/outfits/outfit.ts';
import { getAvailabilityAt } from '../../../../domain/planning/timeline.ts';
import { getOutfitContext, getWeatherAt } from '../../../../domain/planning/weather.ts';
import type { Item, Plan } from '../../../../domain/types.ts';
import { type Occasion } from '../../../../domain/types.ts';
import { LargeOutfit } from '../../components/outfit/OutfitPicture.tsx';
import { SidePanel } from '../../components/SidePanel.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { MovingList } from '../../lib/motion/moving.tsx';
import { useApp } from '../../lib/store.tsx';
import { useBusy } from '../../lib/use-busy.ts';
import { useWide } from '../../lib/use-is-wide.ts';
import { formatTimeOfDay, getWornNote } from '../../lib/words.ts';
import { LookBody } from '../wardrobe/LookPanel.tsx';
import { LookPieces } from '../wardrobe/LookPieces.tsx';
import { PiecePicker } from '../wardrobe/PiecePicker.tsx';
import { PlannedOutfit } from './PlannedOutfit.tsx';
import { formatWeather } from './plan-words.ts';
import { STYLE_ICONS } from './style-icons.tsx';
import { chooseTimeFor, type DayOutfit, isSameDay, isToday } from './week.ts';

interface NewOutfitProps {
  day: number;
  hasOutfit: boolean;
  onAdded: (plan: Plan) => void;
}

function NewOutfit({ day, hasOutfit, onAdded }: NewOutfitProps) {
  const { state, submitChange } = useApp();
  const [isAdding, run] = useBusy();

  const addPlan = async (occasion: Occasion) => {
    const at = chooseTimeFor(day, Date.now(), hasOutfit);
    const plan = { title: OCCASION_INFO[occasion].label, occ: occasion, at };
    const answer = await submitChange<Plan>('POST', '/api/plans', plan, 'Planned');
    if (answer?.data) {
      onAdded(answer.data);
    }
  };

  const styles = OCCASIONS.map(occasion => {
    const StyleIcon = STYLE_ICONS[occasion];

    return (
      <Button
        key={occasion}
        variant="outline"
        className="justify-start font-normal"
        disabled={isAdding}
        onClick={() => run(() => addPlan(occasion))}
      >
        <StyleIcon size={20} />
        {OCCASION_INFO[occasion].label}
      </Button>
    );
  });

  return (
    <div className="grid gap-2">
      <h3 className="text-sm text-muted-foreground">What do you want to wear?</h3>
      {state.items.length ? (
        styles
      ) : (
        <Button href="#add">
          <Icon name="plus" />
          Add clothes
        </Button>
      )}
    </div>
  );
}

interface OutfitTabsProps {
  outfits: DayOutfit[];
  open?: DayOutfit;
  isAdding: boolean;
  onAdd?: () => void;
  onShow: (key: string) => void;
}

function OutfitTabs({ outfits, open, isAdding, onAdd, onShow }: OutfitTabsProps) {
  if (!outfits.length) {
    return null;
  }

  return (
    <div role="group" aria-label="Outfits" className="flex flex-wrap gap-1.5">
      {outfits.map(outfit => {
        const isShown = outfit === open && !isAdding;

        return (
          <Button
            key={outfit.key}
            variant={isShown ? 'default' : 'outline'}
            className="max-w-full font-normal"
            aria-pressed={isShown}
            onClick={() => onShow(outfit.key)}
          >
            <span dir="auto" className="truncate">
              {outfit.title}
            </span>
            {outfit.at !== undefined && (
              <span className="shrink-0 whitespace-nowrap opacity-75">
                {formatTimeOfDay(outfit.at)}
              </span>
            )}
          </Button>
        );
      })}
      {onAdd && (
        <IconButton
          icon="plus"
          label="Add outfit"
          iconSize={18}
          variant={isAdding ? 'default' : 'outline'}
          aria-pressed={isAdding}
          onClick={onAdd}
        />
      )}
    </div>
  );
}

function HiddenPlans({ plans }: { plans: Plan[] }) {
  const { submitChange } = useApp();
  const show = (plan: Plan) =>
    submitChange('PATCH', `/api/plans/${encodeURIComponent(plan.id)}`, { hidden: false }, 'Shown');

  return (
    <section aria-label="Hidden" className="border-t pt-3">
      <h3 className="text-sm text-muted-foreground">Hidden</h3>
      <MovingList>
        {plans.map(plan => (
          <li key={plan.id} className="flex min-h-11 items-center justify-between gap-3 text-sm">
            <span dir="auto" className="truncate">
              {plan.title} {formatTimeOfDay(plan.at)}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Show ${plan.title}`}
              onClick={() => show(plan)}
            >
              Show
            </Button>
          </li>
        ))}
      </MovingList>
    </section>
  );
}

function OutfitElsewhere({ outfit }: { outfit: DayOutfit }) {
  const { state } = useApp();
  const isTrip = outfit.kind === 'trip';

  return (
    <>
      <LargeOutfit items={outfit.items} />
      <Button
        variant="outline"
        href={isTrip ? `#trip-${encodeURIComponent(outfit.tripId!)}` : '#today'}
      >
        <Icon name={isTrip ? 'luggage' : 'today'} size={18} />
        {isTrip ? 'Trip' : 'Today'}
      </Button>
      <LookPieces items={outfit.items} describe={item => getWornNote(item, state)} />
    </>
  );
}

interface OpenOutfitProps {
  outfit?: DayOutfit;
  close: () => void;
  onSwap: (item?: Item) => void;
  onLeave: () => void;
}

function OpenOutfit({ outfit, close, onSwap, onLeave }: OpenOutfitProps) {
  if (!outfit) {
    return <EmptyState title="Nothing worn outside" drawing="folded" />;
  }

  if (outfit.kind === 'plan') {
    return (
      <PlannedOutfit
        key={outfit.key}
        outfit={outfit}
        planned={outfit.planned!}
        onSwap={onSwap}
        onLeave={onLeave}
      />
    );
  }

  if (outfit.kind === 'past' || outfit.kind === 'earlier') {
    const look = { items: outfit.items, occ: outfit.occ };
    return <LookBody key={outfit.key} look={look} close={close} />;
  }

  return <OutfitElsewhere outfit={outfit} />;
}

interface PlanPickerProps {
  outfit: DayOutfit;
  plan: Plan;
  item?: Item;
  close: () => void;
}

function PlanPicker({ outfit, plan, item, close }: PlanPickerProps) {
  const { state, submitChange } = useApp();
  const url = `/api/plans/${encodeURIComponent(plan.id)}`;

  return (
    <PiecePicker
      title={outfit.title}
      start={createOutfit(outfit.items)}
      firstKind={item && getSlot(item)}
      context={getOutfitContext(state, plan.occ, Math.max(plan.at, state.now), plan)}
      checkAvailability={getAvailabilityAt(state, plan.at, plan.id)}
      close={close}
      onSave={ids => submitChange('PATCH', url, { ids }, 'Saved')}
    />
  );
}

interface DayPanelProps {
  day: number;
  title: string;
  outfits: DayOutfit[];
  open?: DayOutfit;
  onChoose: (key: string) => void;
  onAddedElsewhere: (plan: Plan) => void;
  close: () => void;
  startsAdding?: boolean;
}

export function DayPanel(props: DayPanelProps) {
  const { day, title, outfits, open, onChoose, onAddedElsewhere, close, startsAdding } = props;
  const { state } = useApp();
  const isWide = useWide();
  const [wantsToAdd, setWantsToAdd] = useState(!!startsAdding);
  const [swapping, setSwapping] = useState<{ item?: Item } | null>(null);
  const isPast = day < state.now && !isToday(day, state.now);
  const isAdding = !isPast && (wantsToAdd || !open);
  const weather = getWeatherAt(state, open?.at ?? day);
  const hidden = state.plans.filter(plan => plan.hidden && isSameDay(plan.at, day));

  const show = (key: string) => {
    setWantsToAdd(false);
    setSwapping(null);
    onChoose(key);
  };

  const showAdded = (added: Plan) =>
    isSameDay(added.at, day) ? show(added.id) : onAddedElsewhere(added);

  const plan = open?.planned?.plan;
  const picker = swapping && plan && (
    <PlanPicker outfit={open} plan={plan} item={swapping.item} close={() => setSwapping(null)} />
  );
  if (picker && !isWide) {
    return picker;
  }

  const temperature = !isPast && weather.known && (
    <span className="mr-auto text-sm text-muted-foreground">{formatWeather(weather)}</span>
  );

  return (
    <>
      <SidePanel title={title} close={close} link={temperature}>
        <OutfitTabs
          outfits={outfits}
          open={open}
          isAdding={isAdding}
          onAdd={isPast ? undefined : () => setWantsToAdd(!isAdding)}
          onShow={show}
        />
        {isAdding ? (
          <NewOutfit day={day} hasOutfit={outfits.length > 0} onAdded={showAdded} />
        ) : (
          <OpenOutfit
            outfit={open}
            close={close}
            onSwap={item => setSwapping({ item })}
            onLeave={() => {
              if (!isWide) {
                close();
              }
            }}
          />
        )}
        {hidden.length > 0 && <HiddenPlans plans={hidden} />}
      </SidePanel>
      {picker}
    </>
  );
}
