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

// Putting an outfit together by hand: what can be put in, and what is still missing.

interface Choice {
  item: Item;
  availability: Availability;
}
type CheckAvailability = (item: Item) => Availability;

/** Ready ones first, then those that have to be washed. */
const RANK: Record<Availability['k'], number> = { yes: 0, wash: 1, no: 2 };

/** Put one piece in, and take out what cannot be worn with it. */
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

/** Sports clothes only for sport, home clothes and nightwear never, but always what is in the outfit already. */
function listCandidates(items: Item[], start: Outfit, context: OutfitContext): Item[] {
  const startIds = getPieces(start).map(piece => piece.id);
  return items.filter(item => {
    if (getSlot(item) === 'base') {
      return false;
    }
    const isForOccasion = !item.sport || context.occ === 'sporty' || getSlot(item) === 'shoes';
    return (!item.home && isForOccasion) || startIds.includes(item.id);
  });
}

/** The best match with the rest of the outfit first. */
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

/** The piece that is most in the way of wearing it. */
function findObstacle(items: Item[], checkAvailability: CheckAvailability) {
  const obstacles = items
    .map((item): Choice => ({ item, availability: checkAvailability(item) }))
    .filter(choice => choice.availability.k !== 'yes')
    .sort((one, other) => (one.availability.by ?? 0) - (other.availability.by ?? 0));
  return obstacles.at(0);
}

/** Not there at all, or it has to be washed very soon. */
const isUrgent = ({ k, by: deadline }: Availability, now: number) =>
  k === 'no' || (k === 'wash' && isDueSoon(deadline!, now));

const isWhole = (outfit: Outfit) => !!outfit.full || (!!getUpperPiece(outfit) && !!outfit.bottom);

/** What is missing, or which piece cannot be worn just like that. Red when it cannot wait. */
function OutfitNote({ outfit, obstacle }: { outfit: Outfit; obstacle?: Choice }) {
  const { state: state } = useApp();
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
          <span className="truncate text-foreground">{obstacle.item.name}</span>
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
  /** The kind that is open first. */
  firstKind?: Slot;
  context: OutfitContext;
  checkAvailability: (item: Item) => Availability;
  onSave: (ids: string[]) => Promise<unknown>;
  close: () => void;
}

/** The pieces of one outfit, one per kind. Tapping a ticked piece takes it out again. */
export function PiecePicker({
  title,
  start,
  firstKind,
  context,
  checkAvailability,
  onSave,
  close,
}: PiecePickerProps) {
  const { state: state } = useApp();
  const [outfit, setOutfit] = useState(start);
  const [kind, setKind] = useState<Slot>(firstKind ?? chooseFirstKind(start));
  const [query, setQuery] = useState('');
  const chosen = getPieces(outfit);
  const candidates = useMemo(() => listCandidates(state.items, start, context), [state.items]);
  const isFound = createSearch(query);
  // worked out when a kind is opened: the boxes must not move under a finger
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
