import { create } from 'zustand';
import { api, getPersonHeader, RequestError } from '../api.ts';
import { readStored, writeStored } from '../stored.ts';
import type { SentChange } from './everyday-changes.ts';

export interface WaitingChange extends SentChange {
  who?: string;
  text?: string;
  isSent?: boolean;
  isMaybeSent?: boolean;
  failures?: number;
  failedAt?: number;
  isUndo?: boolean;
}

const STORAGE_KEY = 'dresser.outbox';
const LOCK = 'dresser-outbox';
const LONGEST_WAIT = 12_000;
export const SHORT_WAIT = 4000;
const TRY_LATER = [408, 429];
const TRY_AGAIN_AFTER = 8000;
const LONGEST_PAUSE = 10 * 60_000;
const MOST_FAILURES = 10;

export const useOutbox = create<WaitingChange[]>(read);
export const listWaiting = useOutbox.getState;
export const useIsKept = create(() => true);
const undoTokens = new Map<string, string>();

function read(): WaitingChange[] {
  try {
    return JSON.parse(readStored(STORAGE_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function update(changes: WaitingChange[]) {
  useOutbox.setState(changes, true);
  const isStored = writeStored(STORAGE_KEY, changes.length ? JSON.stringify(changes) : null);
  useIsKept.setState(isStored || !changes.length, true);
}

addEventListener('storage', ({ key }) => {
  if (key === STORAGE_KEY || key === null) {
    useOutbox.setState(read(), true);
  }
});

export const isMine = ({ who }: WaitingChange) => !who || who === getPersonHeader();

export const countUnsent = () =>
  listWaiting().filter(change => isMine(change) && !change.isSent).length;

export const hasUnsent = () => countUnsent() > 0;

export const emptyOutbox = () => update([]);

export const createKey = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))))
    .replaceAll('+', '-')
    .replaceAll('/', '_');

const isNewOutfit = ({ url, body }: SentChange) =>
  url === '/api/wear' && !(body as { change?: boolean }).change;

const isAboutWearing = ({ url }: SentChange) => url === '/api/wear';

function withoutCancelled(waiting: WaitingChange[]) {
  const start = waiting.findLastIndex(isNewOutfit);
  const outfit = waiting.slice(start);
  const isAllHere =
    start >= 0 &&
    outfit.every(change => isAboutWearing(change) && !change.isSent && !change.isMaybeSent);

  return isAllHere ? waiting.slice(0, start) : null;
}

export function addToOutbox(change: WaitingChange) {
  const waiting = listWaiting();
  const mine = waiting.filter(isMine);
  const cancelled = change.url === '/api/wear/cancel' ? withoutCancelled(mine) : null;
  const own = cancelled ?? [...mine, { ...change, who: getPersonHeader() || undefined }];
  update([...waiting.filter(one => !isMine(one)), ...own]);
}

export function removeFromOutbox(keys: string[]) {
  if (keys.length) {
    update(listWaiting().filter(({ key }) => !keys.includes(key)));
  }
}

export const listSentKeys = () =>
  listWaiting()
    .filter(change => change.isSent)
    .map(({ key }) => key);

export const isUnreachable = (error: unknown) =>
  error instanceof RequestError && (error.code === 'offline' || error.code === 'away');

const isForLater = (error: unknown) =>
  isUnreachable(error) || (error instanceof RequestError && TRY_LATER.includes(error.status));

const isSignedOut = (error: unknown) =>
  error instanceof RequestError && ['signed_out', 'other_person'].includes(error.code);

export const sendChange = <T>(
  { method, url, body, key, at }: SentChange,
  longestWait = LONGEST_WAIT,
): Promise<T> =>
  api<T>(method, url, body, AbortSignal.timeout(longestWait), {
    'x-dresser-change': key,
    'x-dresser-ago': String(Math.max(0, Date.now() - at)),
  });

const editOutbox = (key: string, edits: Partial<WaitingChange>) =>
  update(listWaiting().map(change => (change.key === key ? { ...change, ...edits } : change)));

function isWorthAnotherTry({ key, failures = 0 }: WaitingChange, error: unknown) {
  if (!(error instanceof RequestError) || error.status < 500 || failures + 1 >= MOST_FAILURES) {
    return false;
  }

  editOutbox(key, { failures: failures + 1, failedAt: Date.now() });
  return true;
}

function isPausing({ failures = 0, failedAt = 0 }: WaitingChange) {
  if (!failures) {
    return false;
  }

  const pause = Math.min(LONGEST_PAUSE, TRY_AGAIN_AFTER * 2 ** (failures - 1));
  return Math.abs(Date.now() - failedAt) < pause;
}

async function sendOne(change: WaitingChange, onRefused: (change: WaitingChange) => void) {
  if (!change.isMaybeSent) {
    editOutbox(change.key, { isMaybeSent: true });
  }

  try {
    const { undo } = await sendChange<{ undo?: string }>(change);
    if (undo) {
      undoTokens.set(change.key, undo);
    }

    editOutbox(change.key, { isSent: true });
    return true;
  } catch (error) {
    if (isForLater(error) || isSignedOut(error) || isWorthAnotherTry(change, error)) {
      return false;
    }

    removeFromOutbox([change.key]);
    onRefused(change);
    return true;
  }
}

async function sendInOrder(onRefused: (change: WaitingChange) => void) {
  for (;;) {
    const next = listWaiting().find(change => isMine(change) && !change.isSent);
    if (!next || isPausing(next) || !(await sendOne(next, onRefused))) {
      return;
    }
  }
}

let sending: Promise<void> | null = null;

export function sendOutbox(onRefused: (change: WaitingChange) => void) {
  const send = () => sendInOrder(onRefused);

  sending ??= Promise.resolve(navigator.locks ? navigator.locks.request(LOCK, send) : send())
    .catch(() => {})
    .finally(() => {
      sending = null;
    });

  return sending;
}

export function startSending(
  onRefused: (change: WaitingChange) => void,
  afterwards: () => Promise<void>,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;

  const send = async () => {
    await sendOutbox(onRefused);
    await afterwards();

    if (!isStopped && hasUnsent()) {
      timer = setTimeout(send, TRY_AGAIN_AFTER);
    }
  };

  send();

  return () => {
    isStopped = true;
    clearTimeout(timer);
  };
}

const toUndo = ({ key, who }: WaitingChange): WaitingChange => ({
  who,
  key: createKey(),
  at: Date.now(),
  method: 'POST',
  url: `/api/undo/change/${key}`,
  isUndo: true,
});

export async function removeChange(key: string): Promise<string | undefined> {
  await sending;
  const change = listWaiting().find(waiting => waiting.key === key && !waiting.isSent);
  if (!change) {
    return undoTokens.get(key) ?? `change/${key}`;
  }

  if (change.isMaybeSent) {
    update(listWaiting().map(waiting => (waiting === change ? toUndo(change) : waiting)));
  } else {
    removeFromOutbox([key]);
  }

  return undefined;
}
