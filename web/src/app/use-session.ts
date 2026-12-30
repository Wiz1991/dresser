import { useEffect, useState } from 'react';
import type { LegalPages } from '../../../domain/types.ts';
import { api } from '../lib/api.ts';
import { readKeptAnswer } from '../lib/offline/kept-answer.ts';
import {
  clearSignedOutPerson,
  isStillHere,
  setSignedInPerson,
  switchTabletPerson,
} from '../lib/signed-in-person.ts';

export interface Session {
  role: string | null;
  google: boolean;
  owner: boolean;
  who?: string;
  way?: 'password' | 'none';
  isNew?: boolean;
  hasPassword?: boolean;
  profiles?: Profile[];
  refused?: string;
  legal?: LegalPages;
  canSignUp?: boolean;
  email?: boolean;
  botCheck?: string;
  mustAgree?: boolean;
  analytics?: string;
}

export interface Profile {
  id: string;
  name: string;
}

const LONGEST_WAIT = 15_000;

type PersonChange = CustomEvent<{ role: string; who: string }>;

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [visit, setVisit] = useState(0);

  const showKept = async () => {
    const stored = await readKeptAnswer<Session>('/api/session');
    if (stored?.role && stored.who && isStillHere(stored.who)) {
      setSession(current => current ?? stored);
    }
  };

  const check = async () => {
    let answer: Session;

    try {
      answer = await api<Session>(
        'GET',
        '/api/session',
        undefined,
        AbortSignal.timeout(LONGEST_WAIT),
      );
    } catch (problem) {
      setError((problem as Error).message);
      return;
    }

    if (!answer.role) {
      await clearSignedOutPerson();
    } else if (answer.who && !(await setSignedInPerson(answer.who))) {
      location.reload();
      return;
    }

    setSession(answer);
    setError('');
  };

  useEffect(() => {
    showKept();
    check();
    const startAfresh = () => location.reload();

    const changePerson = async (event: Event) => {
      const { role, who } = (event as PersonChange).detail;

      if (role !== 'tablet') {
        startAfresh();
        return;
      }

      await switchTabletPerson(who);
      setVisit(count => count + 1);
    };

    addEventListener('dresser:signed-out', startAfresh);
    addEventListener('dresser:who', changePerson);

    return () => {
      removeEventListener('dresser:signed-out', startAfresh);
      removeEventListener('dresser:who', changePerson);
    };
  }, []);

  return { session, error, visit, check };
}
