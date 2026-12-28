import { AsyncLocalStorage } from 'node:async_hooks';

export interface SentChange {
  key: string;
  ago: number;
  ids: number;
  isKnown?: boolean;
  hasUndo?: boolean;
}

export const getUndoToken = (key: string) => `u${key}`;
export const isChangeKey = (key: string) => /^[\w-]{12,40}$/.test(key);

const current = new AsyncLocalStorage<SentChange | undefined>();
const LONGEST_AGO = 60 * 864e5;

export function readSentChange(headers: Record<string, unknown>): SentChange | undefined {
  const key = String(headers['x-dresser-change'] ?? '');
  if (!isChangeKey(key)) {
    return undefined;
  }

  const ago = Number(headers['x-dresser-ago']);
  return { key, ago: ago > 0 ? Math.min(ago, LONGEST_AGO) : 0, ids: 0 };
}

export const runWithSentChange = <T>(change: SentChange | undefined, work: () => T): T =>
  current.run(change, work);

export const getSentChange = () => current.getStore();
