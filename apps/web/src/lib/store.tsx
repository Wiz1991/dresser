import { Toast } from '@base-ui/react/toast';
import { followZones, getDeviceZone } from '@komoda/domain/time.ts';
import type { Changed, Item, State } from '@komoda/domain/types.ts';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ServerDown } from '../components/ServerDown.tsx';
import { api, getPersonHeader, type RequestError } from './api.ts';
import { applyChange, applyChanges, isEveryday, type Method } from './offline/everyday-changes.ts';
import { cachePictures } from './offline/keep-pictures.ts';
import { readKeptAnswer } from './offline/kept-answer.ts';
import {
  addToOutbox,
  createKey,
  hasUnsent,
  isMine,
  isUnreachable,
  listSentKeys,
  removeChange,
  removeFromOutbox,
  SHORT_WAIT,
  sendChange,
  startSending,
  useOutbox,
  type WaitingChange,
} from './offline/outbox.ts';
import {
  addDeviceZone,
  forgetMove,
  isInOtherZone,
  noteMove,
  wasOpenedBySomebody,
} from './time-zone.ts';

const MINUTE = 60_000;
const RECONNECT_AFTER = 4000;
const LOOK_AGAIN_AFTER = 8000;
const SLOW_AFTER = 4000;
const LONGEST_LOAD = 25_000;
const LOCAL = 'local:';

export const toasts = Toast.createToastManager<{ undo?: string }>();

function showToast(text: string, { undo, bad: isBad }: { undo?: string; bad?: boolean } = {}) {
  const messageTime = isBad ? 7000 : 4000;

  toasts.close();

  toasts.add({
    title: text,
    data: { undo },
    timeout: undo ? 6000 : messageTime,
    ...(isBad && { type: 'bad', priority: 'high' }),
  });
}

let refusedTexts: string[] = [];

function describeRefused(texts: string[]) {
  if (texts.length === 1) {
    return texts[0]!;
  }

  return `${texts.length} changes failed. ${[...new Set(texts)].join('. ')}`;
}

function tellRefused({ text, isUndo }: WaitingChange) {
  const notSaved = text ? `Not saved: ${text}` : 'Not saved';
  const texts = [...refusedTexts, isUndo ? 'Couldn’t undo' : notSaved];

  toasts.close();
  refusedTexts = texts;

  toasts.add({
    title: describeRefused(texts),
    data: {},
    timeout: 0,
    type: 'bad',
    priority: 'high',
    onClose: () => {
      if (refusedTexts === texts) {
        refusedTexts = [];
      }
    },
  });
}

const dismissToast = () => toasts.close();

interface AppStore {
  state: State;
  getItem: (id: string) => Item | undefined;
  isOffline: boolean;
  waiting: number;
  submitChange: <T = unknown>(
    method: Method,
    url: string,
    body?: unknown,
    text?: string,
  ) => Promise<Changed<T> | undefined>;
  showToast: typeof showToast;
  dismiss: () => void;
  undo: (id: string) => void;
  refresh: () => Promise<void>;
}

const AppContext = createContext<AppStore | null>(null);

export function useApp() {
  const app = useContext(AppContext);
  if (!app) {
    throw new Error('useApp outside AppProvider');
  }

  return app;
}

function isOfSomebodyElse(state: State) {
  return !!state.who && !!getPersonHeader() && state.who !== getPersonHeader();
}

function useOwnZone() {
  const [isOpenedBySomebody] = useState(wasOpenedBySomebody);
  const isInUse = useRef(isOpenedBySomebody);
  const movedAt = useRef<number | null>(null);

  const settle = () => {
    isInUse.current = false;
    movedAt.current = null;
    forgetMove();
  };

  const follow = (next: State): State => {
    const hasMoved = isInUse.current && isInOtherZone(next);
    if (hasMoved) {
      movedAt.current ??= noteMove();
    }

    const placed = hasMoved ? addDeviceZone(next, movedAt.current!) : next;
    followZones(() => placed.zones ?? []);
    return placed;
  };

  const tellServer = (next: State) => {
    if (!isInUse.current || !isInOtherZone(next)) {
      settle();
      return;
    }

    const ago = Math.max(0, Date.now() - (movedAt.current ?? Date.now()));

    api('POST', '/api/zone', { zone: getDeviceZone(), ago })
      .then(settle)
      .catch(() => {});
  };

  const markInUse = useCallback(() => {
    isInUse.current = true;
  }, []);

  return { follow, tellServer, markInUse };
}

function useServerState() {
  const { follow, tellServer, markInUse } = useOwnZone();
  const [state, setState] = useState<State | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [problem, setProblem] = useState('');
  const revision = useRef(-1);
  const isAway = useRef(false);

  const showKept = async () => {
    const stored = await readKeptAnswer<State>('/api/state');

    if (stored && !isOfSomebodyElse(stored) && revision.current < 0) {
      const kept = follow({ ...stored, outfits: stored.outfits ?? [], now: Date.now() });
      setState(current => current ?? kept);
    }
  };

  const load = async () => {
    const sentKeys = listSentKeys();

    try {
      const next = await api<State>(
        'GET',
        '/api/state',
        undefined,
        AbortSignal.timeout(LONGEST_LOAD),
      );

      if (isOfSomebodyElse(next)) {
        dispatchEvent(new CustomEvent('dresser:who', { detail: next }));
        return false;
      }

      revision.current = next.rev;
      setState(follow({ ...next, outfits: next.outfits ?? [] }));
      isAway.current = !!next.stale;
      setIsOffline(isAway.current);
      setProblem('');

      if (!next.stale) {
        removeFromOutbox(sentKeys);
        tellServer(next);
      }
    } catch (error) {
      const { code, message } = error as RequestError;

      if (code !== 'signed_out') {
        isAway.current = true;
        setIsOffline(true);
        setProblem(message);
      }
    }

    return true;
  };

  const running = useRef<Promise<void> | null>(null);
  const isAskedAgain = useRef(false);

  const refresh = useCallback(async () => {
    if (running.current) {
      isAskedAgain.current = true;
      return running.current;
    }

    const loadUntilCurrent = async () => {
      let isOurs = true;

      do {
        isAskedAgain.current = false;
        isOurs = await load();
      } while (isOurs && isAskedAgain.current);
    };

    running.current = loadUntilCurrent();
    await running.current;
    running.current = null;
  }, []);

  useEffect(() => {
    showKept();
  }, []);

  return { state, isOffline, setIsOffline, isAway, problem, revision, refresh, markInUse };
}

function useSending(canSend: boolean, refresh: () => Promise<void>) {
  const outbox = useOutbox();
  const waiting = useMemo(() => outbox.filter(isMine), [outbox]);
  const unsentCount = waiting.filter(change => !change.isSent).length;
  const isReady = canSend && unsentCount > 0;

  useEffect(() => {
    if (!isReady) {
      return;
    }

    return startSending(tellRefused, refresh);
  }, [isReady, unsentCount, refresh]);

  return { waiting, unsentCount };
}

interface ServerEvents {
  refresh: () => Promise<void>;
  revision: RefObject<number>;
  setIsOffline: (isOffline: boolean) => void;
  markInUse: () => void;
}

function listenToServer({ refresh, revision, setIsOffline }: Omit<ServerEvents, 'markInUse'>) {
  let source: EventSource | null = null;
  let timer = 0;
  let isHeard = false;

  const open = () => {
    source = new EventSource('/api/events');

    source.onmessage = ({ data }) => {
      isHeard = true;
      setIsOffline(false);

      if (Number(data) !== revision.current) {
        refresh();
      }
    };

    source.onerror = () => {
      isHeard = false;
      setIsOffline(true);

      if (source?.readyState === EventSource.CLOSED) {
        source.close();
        refresh();
        timer = window.setTimeout(open, RECONNECT_AFTER);
      }
    };
  };

  const stop = () => {
    source?.close();
    clearTimeout(timer);
  };

  open();

  return {
    stop,
    lose: () => {
      isHeard = false;
    },
    resume: () => {
      if (!isHeard) {
        stop();
        open();
      }
    },
  };
}

function useServerEvents(
  { refresh, revision, setIsOffline, markInUse }: ServerEvents,
  isOffline: boolean,
) {
  const listening = useRef<ReturnType<typeof listenToServer> | null>(null);
  const wasOffline = useRef(false);

  const refreshIfSeen = useCallback(() => {
    if (!document.hidden) {
      refresh();
    }
  }, [refresh]);

  const openAgain = useCallback(() => {
    if (!document.hidden) {
      markInUse();
      refresh();
    }
  }, [refresh, markInUse]);

  useEffect(() => {
    refresh();
    listening.current = listenToServer({ refresh, revision, setIsOffline });
    document.addEventListener('visibilitychange', openAgain);
    window.addEventListener('online', refreshIfSeen);
    window.addEventListener('dresser:fresh', refresh);

    return () => {
      listening.current?.stop();
      document.removeEventListener('visibilitychange', openAgain);
      window.removeEventListener('online', refreshIfSeen);
      window.removeEventListener('dresser:fresh', refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (isOffline) {
      listening.current?.lose();
    } else if (wasOffline.current) {
      listening.current?.resume();
    }

    wasOffline.current = isOffline;
    const timer = setInterval(refreshIfSeen, isOffline ? LOOK_AGAIN_AFTER : MINUTE);
    return () => clearInterval(timer);
  }, [isOffline, refreshIfSeen]);
}

interface AppProviderProps {
  children: ReactNode;
  loading: ReactNode;
}

export function AppProvider({ children, loading }: AppProviderProps) {
  const { state, isOffline, setIsOffline, isAway, problem, revision, refresh, markInUse } =
    useServerState();

  useServerEvents({ refresh, revision, setIsOffline, markInUse }, isOffline);

  const { waiting, unsentCount } = useSending(!!state && !isOffline, refresh);
  const shown = useMemo(() => state && applyChanges(state, waiting), [state, waiting]);
  const now = useRef({ shown, isOffline });
  now.current = { shown, isOffline };

  const send = useCallback(
    async <T,>(request: () => Promise<Changed<T>>, text?: string) => {
      const result = await request();
      await refresh();

      if (text) {
        showToast(text, { undo: result?.undo });
      }

      return result;
    },
    [refresh],
  );

  const askPatiently = useCallback(
    async <T,>(method: Method, url: string, body: unknown) => {
      const stop = new AbortController();

      const timer = setTimeout(async () => {
        await refresh();

        if (isAway.current) {
          stop.abort(new DOMException('The server didn’t answer', 'TimeoutError'));
        }
      }, SLOW_AFTER);

      try {
        return await api<T>(method, url, body, stop.signal);
      } finally {
        clearTimeout(timer);
      }
    },
    [refresh, isAway],
  );

  const keep = useCallback(
    <T,>(change: WaitingChange, text?: string): Changed<T> => {
      const { data } = applyChange(now.current.shown!, change);
      addToOutbox({ ...change, text });

      if (text) {
        showToast(text, { undo: LOCAL + change.key });
      }

      return { ok: true, rev: revision.current, data: data as T };
    },
    [revision],
  );

  const submitChange = useCallback(
    async <T,>(...[method, url, body, text]: Parameters<AppStore['submitChange']>) => {
      markInUse();

      if (text) {
        dismissToast();
      }

      try {
        if (!isEveryday(method, url)) {
          return await send(() => askPatiently<Changed<T>>(method, url, body), text);
        }

        const change = { key: createKey(), at: Date.now(), method, url, body };

        if (now.current.isOffline || hasUnsent()) {
          return keep<T>(change, text);
        }

        try {
          return await send(() => sendChange<Changed<T>>(change, SHORT_WAIT), text);
        } catch (error) {
          if (!isUnreachable(error)) {
            throw error;
          }

          setIsOffline(true);
          return keep<T>({ ...change, isMaybeSent: true }, text);
        }
      } catch (error) {
        showToast((error as Error).message, { bad: true });
        return undefined;
      }
    },
    [send, askPatiently, keep, setIsOffline, markInUse],
  );

  const undo = useCallback(
    async (id: string) => {
      dismissToast();
      const undoId = id.startsWith(LOCAL) ? await removeChange(id.slice(LOCAL.length)) : id;
      if (undoId) {
        await submitChange('POST', `/api/undo/${undoId}`, undefined, 'Undone');
      }
    },
    [submitChange],
  );

  const itemsById = useMemo(() => new Map(shown?.items.map(item => [item.id, item])), [shown]);

  useEffect(() => {
    if (state && !isOffline) {
      cachePictures(state);
    }
  }, [state, isOffline]);

  if (!shown) {
    return <>{problem ? <ServerDown onRetry={refresh} /> : loading}</>;
  }

  const app: AppStore = {
    state: shown,
    getItem: id => itemsById.get(id),
    isOffline,
    waiting: unsentCount,
    submitChange,
    showToast,
    dismiss: dismissToast,
    undo,
    refresh,
  };

  return <AppContext.Provider value={app}>{children}</AppContext.Provider>;
}
