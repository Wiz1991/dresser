import { useCallback, useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { Draft, Item } from '../../../../../domain/types.ts';
import { api } from '../../../lib/api.ts';
import { useApp } from '../../../lib/store.tsx';
import { readStored, writeStored } from '../../../lib/stored.ts';
import { clearEmptyFields } from '../../garment/form/clear-empty-fields.ts';

type Edits = Record<string, Partial<Item>>;

const STORAGE_KEY = 'dresser.draft-edits';

const useEdits = create<Edits>(loadEdits);
const getEdits = useEdits.getState;
const timers = new Map<string, number>();

const restoreCleared = (item: Partial<Item>) =>
  Object.fromEntries(Object.entries(item).map(([field, value]) => [field, value ?? undefined]));

function loadEdits(): Edits {
  try {
    const stored: Edits = JSON.parse(readStored(STORAGE_KEY) ?? '{}');

    return Object.fromEntries(
      Object.entries(stored).map(([id, item]) => [id, restoreCleared(item)]),
    );
  } catch {
    return {};
  }
}

function setEdits(edits: Edits) {
  useEdits.setState(edits, true);
  const text = JSON.stringify(edits, (_, value) => (value === undefined ? null : value));
  writeStored(STORAGE_KEY, Object.keys(edits).length ? text : null);
}

const cancelSending = (id: string) => clearTimeout(timers.get(id));

function forgetEdits(id: string) {
  cancelSending(id);
  const { [id]: _forgotten, ...rest } = getEdits();
  setEdits(rest);
}

function keepEditsOf(draftIds: string[]) {
  const edits = getEdits();
  const stored = Object.entries(edits).filter(([id]) => draftIds.includes(id));
  if (stored.length < Object.keys(edits).length) {
    setEdits(Object.fromEntries(stored));
  }
}

const mergeItems = (older: Partial<Item>, newer: Partial<Item>): Partial<Item> => ({
  ...older,
  ...newer,
  ...((older.src || newer.src) && { src: { ...older.src, ...newer.src } }),
  ...((older.photos || newer.photos) && { photos: { ...older.photos, ...newer.photos } }),
});

const SEND_DELAY = 900;

function addEdit(id: string, change: Partial<Item>, send: (id: string) => void) {
  const edits = getEdits();
  setEdits({ ...edits, [id]: mergeItems(edits[id] ?? {}, change) });
  cancelSending(id);

  timers.set(
    id,
    window.setTimeout(() => send(id), SEND_DELAY),
  );
}

interface AcceptOptions {
  into?: string;
  isQuiet?: boolean;
  extra?: Partial<Item>;
}

function dropIdentity(item: Partial<Item>): Partial<Item> {
  const { name: _name, type: _type, src, ...rest } = item;
  if (!src) {
    return rest;
  }

  const { name: _nameSource, type: _typeSource, ...sources } = src;
  return { ...rest, src: sources };
}

function describeAccepted({ into, isQuiet }: AcceptOptions) {
  if (isQuiet) {
    return undefined;
  }

  return into ? 'Merged' : 'Saved';
}

function useSendEdits() {
  const { refresh } = useApp();
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;

  return useCallback(async (id: string) => {
    const sent = getEdits()[id];
    if (!sent) {
      return;
    }

    try {
      await api('PATCH', `/api/drafts/${id}`, { item: clearEmptyFields(sent) });
      await latestRefresh.current();
    } catch {
      return;
    }

    if (getEdits()[id] === sent) {
      forgetEdits(id);
    }
  }, []);
}

function useDraftDecisions() {
  const { submitChange, showToast } = useApp();

  const accept = async (draft: Draft, options: AcceptOptions = {}) => {
    const { into, extra } = options;
    const edited = mergeItems(getEdits()[draft.id] ?? {}, extra ?? {});
    const item = into ? dropIdentity(edited) : edited;
    cancelSending(draft.id);

    const answer = await submitChange<Item>(
      'POST',
      `/api/drafts/${draft.id}/accept`,
      {
        ...(Object.keys(item).length && { item: clearEmptyFields(item) }),
        ...(into && { into }),
      },
      describeAccepted(options),
    );
    if (answer) {
      forgetEdits(draft.id);
    }

    return answer?.data ?? null;
  };

  const remove = async (draft: Draft, message = 'Deleted') => {
    const answer = await submitChange('DELETE', `/api/drafts/${draft.id}`, undefined, message);
    if (answer) {
      forgetEdits(draft.id);
    }

    return !!answer;
  };

  const acceptAll = async (drafts: Draft[], onProgress: (left: number) => void) => {
    const saved: Item[] = [];

    for (const draft of drafts) {
      onProgress(drafts.length - saved.length);
      const item = await accept(draft, { isQuiet: true });
      if (!item) {
        break;
      }

      saved.push(item);
    }

    onProgress(0);

    if (saved.length === drafts.length) {
      showToast(`${saved.length} saved`);
    }

    return saved;
  };

  return { accept, acceptAll, remove };
}

export function useDrafts() {
  const { state, submitChange, showToast } = useApp();
  const edits = useEdits();
  const send = useSendEdits();
  useEffect(() => keepEditsOf(state.drafts.map(draft => draft.id)), [state.drafts]);

  const getItem = (draft: Draft): Partial<Item> => {
    const edited = edits[draft.id];
    return edited ? mergeItems(draft.item, edited) : draft.item;
  };

  const edit = (id: string, change: Partial<Item>) => addEdit(id, change, send);
  return { state, act: submitChange, say: showToast, getItem, edit, ...useDraftDecisions() };
}

export type Drafts = ReturnType<typeof useDrafts>;
