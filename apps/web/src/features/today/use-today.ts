import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { isOutingOn } from '@komoda/domain/day/outings.ts';
import type { OutfitContext } from '@komoda/domain/outfits/context.ts';
import { createOutfit, getLookKey, getPieces, type Outfit } from '@komoda/domain/outfits/outfit.ts';
import type { Planned } from '@komoda/domain/planning/planned-use.ts';
import type { Item, Outing, Slot } from '@komoda/domain/types.ts';
import { useEffect, useMemo, useState } from 'react';
import { getStage, type Stage } from '../../components/stage/stage.ts';
import { countEvent } from '../../lib/analytics.ts';
import { useApp } from '../../lib/store.tsx';
import { findHomeOutfit } from './home-outfit.ts';
import { useOutfitActions } from './use-outfit-actions.ts';
import { listToPutAway } from './use-sorting.ts';
import { type CurrentSuggestion, swapPiece, useSuggestion } from './use-suggestion.ts';

type Opened =
  | { kind: 'swap'; item: Item }
  | { kind: 'home-piece'; item?: Item }
  | { kind: 'back-home'; outingId: string }
  | { kind: 'home-clothes' };

export type OpenPanel =
  | {
      kind: 'swap';
      place: Slot;
      outfit: Outfit;
      context: OutfitContext;
      planned?: Map<string, Planned['plan']>;
      onPick: (id: string | null) => void;
    }
  | { kind: 'home-piece'; item?: Item }
  | { kind: 'back-home'; outing: Outing };

export type View = 'worn' | 'home' | 'suggestion';

function useOutings() {
  const { state } = useApp();

  const day = useMemo(() => state.day.filter(outing => isOutingOn(outing, state.now)), [state]);

  const left = day.filter(
    outing => outing.end && !outing.home && listToPutAway(outing, state.day).length,
  );

  return {
    day,
    outside: day.findLast(outing => !outing.end && !outing.home),
    left: left.reverse(),
  };
}

let lastCounted = '';

function useOfferCount(outfit: Outfit | null, { session, planned }: CurrentSuggestion) {
  const isOwnMix = Object.keys(session.lock).length > 0;
  const look = outfit && !isOwnMix ? `${session.day} ${getLookKey(outfit)}` : '';
  const isPlanned = !!planned;
  const turn = session.seen.length + 1;

  useEffect(() => {
    if (look && look !== lastCounted) {
      lastCounted = look;
      countEvent('outfit offered', { isPlanned, turn });
    }
  }, [look, isPlanned, turn]);
}

const chooseView = ({ tab, isWorn }: Stage): View => {
  if (isWorn) {
    return 'worn';
  }

  return tab === 'home' ? 'home' : 'suggestion';
};

export function useToday() {
  const { state, getItem } = useApp();
  const suggestion = useSuggestion(state);
  const [opened, setOpened] = useState<Opened | null>(null);
  const close = () => setOpened(null);
  const actions = useOutfitActions(suggestion, close);
  const { day, outside, left } = useOutings();

  const stage = getStage(state, suggestion, outside);
  const view = chooseView(stage);

  const outfit = view === 'suggestion' ? suggestion.outfit : null;
  useOfferCount(outfit, suggestion);
  const worn = view === 'worn' ? outside!.ids.map(getItem).filter(item => !!item) : [];

  const describeSwap = (item: Item): OpenPanel | null => {
    const place = getSlot(item);

    if (view === 'worn') {
      const context = { ...suggestion.context, occ: outside!.occ, at: undefined };
      const current = worn.find(({ id }) => id === item.id) ?? createOutfit(worn)[place];
      const outfit = { ...createOutfit(worn), [place]: current };
      const onPick = (id: string | null) => actions.changeWorn(outside!, current, id);
      return { kind: 'swap', place, outfit, context, onPick };
    }

    return (
      outfit && {
        kind: 'swap',
        place,
        outfit,
        context: suggestion.context,
        planned: suggestion.kept,
        onPick: id => {
          swapPiece(suggestion, place, id);
          countEvent('piece swapped', { isEmptied: id === null });
        },
      }
    );
  };

  const findPanel = (): OpenPanel | null => {
    if (opened?.kind === 'back-home') {
      const outing = day.find(({ id }) => id === opened.outingId);
      return outing ? { kind: 'back-home', outing } : null;
    }

    if (opened?.kind === 'swap') {
      return describeSwap(opened.item);
    }

    return opened?.kind === 'home-piece' && view === 'home' ? opened : null;
  };

  return {
    suggestion,
    view,
    outside,
    left,
    outfit,
    shownPlanId: view === 'suggestion' ? suggestion.planned?.plan.id : undefined,
    worn,
    atHome: findHomeOutfit(state),
    stage,
    panel: findPanel(),
    isChoosingHomeClothes: opened?.kind === 'home-clothes',
    isChanging: (item: Item) => {
      if (opened?.kind === 'swap') {
        return view === 'worn'
          ? opened.item.id === item.id
          : getSlot(opened.item) === getSlot(item);
      }

      return opened?.kind === 'home-piece' && opened.item?.id === item.id;
    },
    openSwap: (item: Item) => setOpened({ kind: 'swap', item }),
    openHomePiece: (item?: Item) => setOpened({ kind: 'home-piece', item }),
    openHomeClothes: () => setOpened({ kind: 'home-clothes' }),
    openBackHome: (outing: Outing) => setOpened({ kind: 'back-home', outingId: outing.id }),
    close,
    wear: () => actions.wear(getPieces(outfit!)),
    takeAnother: () => {
      close();
      actions.showAnother();
    },
    cancelWearing: () => {
      close();
      actions.cancelWearing();
    },
  };
}

export type Today = ReturnType<typeof useToday>;
