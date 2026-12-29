import { useMemo, useRef, useState } from 'react';
import { getSlot, SLOTS } from '../../../../domain/clothes/kinds.ts';
import { getAvailabilityAt } from '../../../../domain/planning/timeline.ts';
import type { Item, Trip } from '../../../../domain/types.ts';
import { copyText } from '../../lib/copy-text.ts';
import { navigate, watchLeaving } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { finishTrip, getTripUrl } from './current-trip.ts';
import { getBasicId, getSuitcase, getTripStage, type Suitcase } from './suitcase.ts';
import { writeTripAsText } from './trip-list.ts';
import { useLiveState, useNow } from './use-live-state.ts';

interface Queue {
  last: Promise<unknown>;
  openCount: number;
  packed: string[];
}

interface TickOptions {
  swaps?: Trip['swaps'];
  toast?: string;
}

function usePackingTicks(saved: Trip) {
  const { submitChange } = useApp();
  const [draft, setDraft] = useState<string[] | null>(null);
  const queue = useRef<Queue>({ last: Promise.resolve(), openCount: 0, packed: saved.packed });
  if (!queue.current.openCount) {
    queue.current.packed = saved.packed;
  }

  const trip = useMemo(() => (draft ? { ...saved, packed: draft } : saved), [saved, draft]);

  const tick = (ids: string[], isPacked: boolean, { swaps, toast }: TickOptions = {}) => {
    const { current } = queue;
    const packed = isPacked
      ? [...new Set([...current.packed, ...ids])]
      : current.packed.filter(id => !ids.includes(id));

    current.packed = packed;
    current.openCount++;
    setDraft(packed);

    const send = async () => {
      const answer = await submitChange(
        'PATCH',
        getTripUrl(trip),
        { packed, ticks: { ids, on: isPacked }, ...(swaps && { swaps }) },
        toast,
      );

      current.openCount--;

      if (!current.openCount) {
        setDraft(null);
      }

      return answer;
    };

    const sent = current.last.then(send);
    current.last = sent;
    return sent;
  };

  return { trip, tick, waitForTicks: () => queue.current.last };
}

const getOutfitIds = ({ packing }: Suitcase): Record<number, string[]> =>
  Object.fromEntries(packing.days.flatMap(day => (day.outfit ? [[day.d, day.outfit.ids]] : [])));

export function useTrip(saved: Trip) {
  const { trip, tick, waitForTicks } = usePackingTicks(saved);
  const now = useNow(30_000);
  const state = useLiveState(now);
  const suitcase = useMemo(() => getSuitcase(state, trip), [state, trip]);

  const getAvailability = useMemo(
    () => getAvailabilityAt(state, trip.from, trip.id),
    [state, trip],
  );

  const { items, basics, tickedIds, absentIds } = suitcase;
  const isPacked = (item: Item) => tickedIds.has(item.id) && !absentIds.has(item.id);
  const stage = getTripStage(trip);

  const tickItems = (ids: string[], isTicked: boolean, toast?: string) => {
    const swaps = !trip.swaps && isTicked ? getOutfitIds(suitcase) : undefined;
    return tick(ids, isTicked, { swaps, toast });
  };

  return {
    trip,
    state,
    now,
    suitcase,
    getAvailability,
    stage,
    isPlanned: stage === 'planned',
    isDone: stage === 'done',
    isPacked,
    packedItems: items.filter(isPacked),
    unpackedItems: items.filter(item => !isPacked(item)),
    unpackedBasics: basics.filter(basic => !tickedIds.has(getBasicId(basic.what))),
    packableIds: [
      ...items.map(item => item.id),
      ...basics.map(basic => getBasicId(basic.what)),
    ].filter(id => !absentIds.has(id)),
    tickItems,
    waitForTicks,
  };
}

export type TripView = ReturnType<typeof useTrip>;

export function useTripActions(view: TripView) {
  const { submitChange, showToast } = useApp();
  const { trip, suitcase, packableIds, waitForTicks, tickItems } = view;
  const { items, tickedIds, absentIds } = suitcase;
  const patch = (changes: Record<string, unknown>, toast: string) =>
    submitChange('PATCH', getTripUrl(trip), changes, toast);

  return {
    leave: async (isAll: boolean) => {
      await waitForTicks();
      const packed = isAll ? [...new Set([...trip.packed, ...packableIds])] : trip.packed;

      const swaps = Object.fromEntries(
        Object.entries(getOutfitIds(suitcase)).filter(([, ids]) =>
          ids.every(id => !absentIds.has(id) && (isAll || tickedIds.has(id))),
        ),
      );

      return patch(
        { state: 'away', packed, ticks: { ids: isAll ? packableIds : [], on: true }, swaps },
        'Packed',
      );
    },
    finish: () =>
      finishTrip(
        submitChange,
        trip,
        items.filter(item => item.status === 'packed'),
      ),
    packAll: () => tickItems(packableIds, true, 'Packed'),
    chooseOutfit: (day: number, ids: string[]) =>
      patch({ swaps: { ...getOutfitIds(suitcase), [day]: ids } }, 'Saved'),
    resetOutfits: () => patch({ swaps: null }, 'Shuffled'),
    copyList: async () => {
      const isCopied = await copyText(writeTripAsText(trip, suitcase));

      if (isCopied) {
        showToast('Copied');
      } else {
        showToast('Copying blocked, use Print', { bad: true });
      }
    },
    remove: async () => {
      const hasLeft = watchLeaving();
      const answer = await submitChange('DELETE', getTripUrl(trip), undefined, 'Deleted');
      if (answer && !hasLeft()) {
        navigate('plan');
      }
    },
  };
}

export type TripActions = ReturnType<typeof useTripActions>;

export const listAddable = ({ state, suitcase, getAvailability }: TripView) =>
  state.items
    .filter(item => !suitcase.items.some(({ id }) => id === item.id))
    .filter(item => getAvailability(item).k !== 'no')
    .sort((one, other) => SLOTS.indexOf(getSlot(one)) - SLOTS.indexOf(getSlot(other)));
