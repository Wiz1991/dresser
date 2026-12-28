import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { Occasion, Slot } from '../../../../domain/types.ts';

export type SlotIds = Partial<Record<Slot, string | null>>;

export interface Session {
  day: string;
  occ: Occasion | null;
  planId: string | null;
  home?: boolean;
  lock: SlotIds;
  seen: string[];
  pin: { o: SlotIds; temp: number; rain: boolean } | null;
}

export const startSession = (day: string): Session => ({
  day,
  occ: null,
  planId: null,
  lock: {},
  seen: [],
  pin: null,
});

const useStored = create<Session>(() => startSession(''));
const getSession = useStored.getState;
export const updateSession = (change: Partial<Session>) => useStored.setState(change);

export const askAgain = (change: Partial<Session> = {}) =>
  updateSession({ lock: {}, seen: [], pin: null, ...change });

export function showWhatIsOn(asked: Session) {
  const session = getSession();
  const isSameQuestion =
    session.occ === asked.occ && session.planId === asked.planId && !!session.home === !!asked.home;
  if (isSameQuestion) {
    askAgain({ occ: null, planId: null, home: false });
  }
}

export function useSession(day: string): Session {
  const current = useStored();
  const clean = useMemo(() => startSession(day), [day]);

  useEffect(() => {
    if (getSession().day !== day) {
      useStored.setState(startSession(day), true);
    }
  }, [day]);

  return current.day === day ? current : clean;
}

export function pinOutfit(day: string, pin: Session['pin']) {
  if (getSession().day === day) {
    updateSession({ pin });
  }
}
