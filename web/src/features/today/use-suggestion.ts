import { useEffect, useMemo } from 'react';
import { getLookKey } from '../../../../domain/outfits/outfit.ts';
import type { Planned } from '../../../../domain/planning/planned-use.ts';
import { getUpcomingOutfits } from '../../../../domain/planning/timeline.ts';
import { getWardrobeDay } from '../../../../domain/time.ts';
import type { Slot, State } from '../../../../domain/types.ts';
import { getSuggestion, listSlotIds, type Suggestion } from './suggestion.ts';
import { pinOutfit, type Session, updateSession, useSession } from './suggestion-session.ts';

export interface CurrentSuggestion extends Suggestion {
  session: Session;
  coming: Planned[];
}

const describeQuestion = ({ context, planned }: Pick<Suggestion, 'context' | 'planned'>) => ({
  temp: context.temp,
  rain: context.rain,
  occ: context.occ,
  planId: planned?.plan.id,
});

export function useSuggestion(state: State): CurrentSuggestion {
  const session = useSession(getWardrobeDay(state.now));
  const coming = useMemo(() => getUpcomingOutfits(state), [state]);
  const suggestion = useMemo(() => getSuggestion(state, coming, session), [state, coming, session]);

  useEffect(() => {
    const { outfit, needs } = suggestion;

    if (!session.pin && outfit && !needs.length) {
      pinOutfit(session.day, {
        ...describeQuestion(suggestion),
        o: listSlotIds(outfit),
      });
    }
  }, [session, suggestion]);

  return { ...suggestion, session, coming };
}

export function showAnotherOutfit({
  outfit,
  ready,
  session,
}: Pick<CurrentSuggestion, 'outfit' | 'ready' | 'session'>): string | null {
  const current = outfit ? getLookKey(outfit) : '';
  const others = ready.filter(scored => getLookKey(scored.o) !== current);
  if (!others.length) {
    return 'No other outfit';
  }

  const hasUnseen = others.some(scored => !session.seen.includes(getLookKey(scored.o)));
  updateSession({ pin: null, seen: hasUnseen ? [...session.seen, current] : [current] });
  return hasUnseen ? null : 'Back to the first';
}

export function swapPiece(
  suggestion: Pick<CurrentSuggestion, 'outfit' | 'context' | 'planned' | 'session'>,
  place: Slot,
  id: string | null,
) {
  const { outfit, session } = suggestion;

  updateSession({
    lock: { ...session.lock, [place]: id },
    pin: {
      ...describeQuestion(suggestion),
      o: { ...(outfit ? listSlotIds(outfit) : {}), [place]: id },
    },
  });
}
