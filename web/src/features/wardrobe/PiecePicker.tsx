import { useMemo, useState } from 'react';
import { getSlot } from '../../../../domain/clothes/kinds.ts';
import type { Availability } from '../../../../domain/laundry/availability.ts';
import type { OutfitContext } from '../../../../domain/outfits/context.ts';
import { getPieces, getUpperPiece, type Outfit } from '../../../../domain/outfits/outfit.ts';
import { scoreOutfit } from '../../../../domain/outfits/score.ts';
import type { Item, Slot } from '../../../../domain/types.ts';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { cn } from '../../lib/cn.ts';
import { useApp } from '../../lib/store.tsx';
import { GarmentStrip } from '../planning/GarmentStrip.tsx';
import { describeAvailability, isDueSoon } from '../planning/plan-words.ts';
import { GarmentBox } from './GarmentChoices.tsx';
import { createSearch } from './garment-search.ts';
import { KIND_ORDER } from './kinds.ts';
import { GarmentFinder, PickGrid } from './PickerParts.tsx';

interface Choice {
  item: Item;
  availability: Availability;
}

type CheckAvailability = (item: Item) => Availability;

const RANK: Record<Availability['k'], number> = { yes: 0, wash: 1, no: 2 };

function putIn(outfit: Outfit, item: Item): Outfit {
  const place = getSlot(item);
  const next = { ...outfit, [place]: item };

  if (place === 'full') {
    delete next.top;
    delete next.bottom;
  }

  if (place === 'top' || place === 'bottom') {
    delete next.full;
  }

  return next;
}

function takeOut(outfit: Outfit, place: Slot): Outfit {
  const next = { ...outfit };
  delete next[place];
  return next;
}

function chooseFirstKind(outfit: Outfit): Slot {
  if (outfit.full) {
    return 'full';
  }

  return outfit.mid ? 'mid' : 'top';
}

function listCandidates(items: Item[], start: Outfit, context: OutfitContext): Item[] {
  const pieces = getPieces(start);
  const startIds = pieces.map(piece => piece.id);
  const notOwned = pieces.filter(piece => !items.some(item => item.id === piece.id));

  return [...notOwned, ...items].filter(item => {
    if (getSlot(item) === 'base') {
      return false;
    }

    const isForOccasion = !item.sport || context.occ === 'sporty' || getSlot(item) === 'shoes';
    return (!item.home && isForOccasion) || startIds.includes(item.id);
  });
}

function rankChoices(
  items: Item[],
  outfit: Outfit,
  context: OutfitContext,
  checkAvailability: CheckAvailability,
): Choice[] {
  return items
    .map(item => ({
      item,
      availability: checkAvailability(item),
      score: scoreOutfit(putIn(outfit, item), context),
    }))
    .sort(
      (one, other) =>
        RANK[one.availability.k] - RANK[other.availability.k] || other.score - one.score,
    );
}

function findObstacle(items: Item[], checkAvailability: CheckAvailability) {
  const obstacles = items
    .map((item): Choice => ({ item, availability: checkAvailability(item) }))
    .filter(choice => choice.availability.k !== 'yes')
    .sort((one, other) => (one.availability.by ?? 0) - (other.availability.by ?? 0));

  return obstacles.at(0);
}

const isUrgent = ({ k, by: deadline }: Availability, now: number) =>
  k === 'no' || (k === 'wash' && isDueSoon(deadline!, now));

const isWhole = (outfit: Outfit) => !!outfit.full || (!!getUpperPiece(outfit) && !!outfit.bottom);

function OutfitNote({ outfit, obstacle }: { outfit: Outfit; obstacle?: Choice }) {
  const { state } = useApp();
  const isReady = isWhole(outfit);
  const isCalm = isReady && !(obstacle && isUrgent(obstacle.availability, state.now));
  const missing = getUpperPiece(outfit) ? 'Add trousers' : 'Add a top';

  return (
    <p
      className={cn(
        'flex min-w-0 items-baseline gap-2 text-[13px] empty:hidden max-sm:-order-1 max-sm:basis-full',
        isCalm ? 'text-muted-foreground' : 'text-destructive',
      )}
      aria-live="polite"
    >
      {!isReady && missing}
      {isReady && obstacle && (
        <>
          <span dir="auto" className="truncate text-foreground">
            {obstacle.item.name}
          </span>
          <span className="shrink-0">
            {describeAvailability(obstacle.availability, obstacle.item)}
          </span>
        </>
      )}
    </p>
  );
}

interface PiecePickerProps {
  title: string;
  start: Outfit;
  firstKind?: Slot;
  context: OutfitContext;
  checkAvailability: (item: Item) => Availability;
  onSave: (ids: string[]) => Promise<unknown>;
  close: () => void;
}

export function PiecePicker({
  title,
  start,
  firstKind,
  context,
  checkAvailability,
  onSave,
  close,
}: PiecePickerProps) {
  const { state } = useApp();
  const [outfit, setOutfit] = useState(start);
  const [kind, setKind] = useState<Slot>(firstKind ?? chooseFirstKind(start));
  const [query, setQuery] = useState('');
  const chosen = getPieces(outfit);
  const candidates = useMemo(() => listCandidates(state.items, start, context), [state.items]);
  const isFound = createSearch(query);

  const choices = useMemo(() => {
    const shown = candidates.filter(isFound ?? (item => getSlot(item) === kind));
    return rankChoices(shown, outfit, context, checkAvailability);
  }, [candidates, kind, query]);

  return (
    <Sheet
      title={title}
      close={close}
      isWide
      onDo={() => onSave(chosen.map(item => item.id))}
      isBlocked={!isWhole(outfit)}
      isEnterFree
      footer={
        <>
          <GarmentStrip items={chosen} isRow className="mr-auto min-w-0 flex-1" />
          <OutfitNote outfit={outfit} obstacle={findObstacle(chosen, checkAvailability)} />
        </>
      }
    >
      <GarmentFinder
        query={query}
        onQuery={setQuery}
        kinds={KIND_ORDER.filter(other => candidates.some(item => getSlot(item) === other))}
        kind={isFound ? null : kind}
        onKind={setKind}
      />
      <PickGrid isEmpty={!choices.length}>
        {choices.map(({ item, availability }) => {
          const place = getSlot(item);
          const isOn = outfit[place]?.id === item.id;

          return (
            <GarmentBox
              isTickable
              key={item.id}
              item={item}
              isOn={isOn}
              isDisabled={availability.k === 'no' && !isOn}
              line={describeAvailability(availability, item)}
              isRed={isUrgent(availability, state.now)}
              onPick={() => setOutfit(isOn ? takeOut(outfit, place) : putIn(outfit, item))}
            />
          );
        })}
      </PickGrid>
    </Sheet>
  );
}
