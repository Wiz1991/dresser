import { useEffect, useRef, useState } from 'react';
import type { BodyChart, GarmentType } from '../../../../domain/types.ts';
import { type GarmentFit, type ShopPage, type State } from '../../../../domain/types.ts';
import { api } from '../../lib/api.ts';
import { type Sized } from '../../lib/fitcheck/best-size.ts';
import { canCheckFit } from '../../lib/fitcheck/reference.ts';
import { parseSizes } from '../../lib/fitcheck/sizes.ts';
import { useApp } from '../../lib/store.tsx';
import {
  type CheckDraft,
  createDraft,
  getKeptDraft,
  keepDraft,
  suggestSizes,
} from './check-draft.ts';
import type { ShopProduct } from './opened-product.ts';

interface ChartAnswer {
  fit?: GarmentFit;
  body?: BodyChart;
  guide?: Sized['guide'];
  note?: string;
  type?: GarmentType;
  name?: string;
  sizes?: string[];
  about?: ShopPage;
}

type Source = { url: string } | { text: string };
type Question = Source & { type?: GarmentType; size?: string; elsewhere?: boolean };

async function askForSizes(question: Question, signal: AbortSignal): Promise<ChartAnswer> {
  const answer = await api<{ data?: ChartAnswer }>('POST', '/api/fit/sizechart', question, signal);
  return answer.data ?? {};
}

async function readProductPage(draft: CheckDraft, state: State, signal: AbortSignal) {
  const answer = await askForSizes({ url: draft.url }, signal);
  const isFitKnown = !!answer.type && canCheckFit({ type: answer.type });
  const type = isFitKnown ? answer.type : draft.type;

  return {
    type,
    sizes: type ? suggestSizes(state, type, answer.sizes) : '',
    typedFits: {},
    page: {
      sizes: answer.sizes ?? [],
      isOtherThing: !!answer.type && !isFitKnown,
      name: answer.name,
      note: answer.note,
      about: answer.about,
    },
  } satisfies Partial<CheckDraft>;
}

async function readSizeFits(
  source: Source,
  { type, sizes }: { type: GarmentType; sizes: string[] },
  { signal, onStart }: { signal: AbortSignal; onStart: (size: string) => void },
): Promise<Sized[]> {
  const read: Sized[] = [];

  for (const size of sizes) {
    onStart(size);
    const answer = await askForSizes({ ...source, type, size, elsewhere: true }, signal);
    const known = Object.entries(answer.fit ?? {}).filter(([, length]) => length);

    read.push({
      size,
      note: answer.note,
      ...(answer.body && { bodyChart: answer.body }),
      ...(answer.guide && { guide: answer.guide }),
      ...(known.length && { fit: Object.fromEntries(known) as GarmentFit }),
    });
  }

  return read;
}

interface ReadOptions {
  state: State;
  signal: AbortSignal;
  onProgress: (text: string) => void;
  onChange: (changes: Partial<CheckDraft>) => void;
}

async function readDraft(
  begin: CheckDraft,
  { state, signal, onProgress, onChange }: ReadOptions,
): Promise<Sized[] | null> {
  const isLink = begin.mode === 'link';
  let draft = begin;

  if (isLink && !draft.page) {
    onProgress('Reading');
    const change = await readProductPage(draft, state, signal);
    onChange(change);
    draft = { ...draft, ...change };
  }

  const { type, url, chart } = draft;
  const sizes = parseSizes(draft.sizes);
  if (!type || !sizes.length || (isLink && draft.page?.isOtherThing)) {
    return null;
  }

  return readSizeFits(
    isLink ? { url } : { text: chart },
    { type, sizes },
    { signal, onStart: size => onProgress(`Checking ${size}`) },
  );
}

type Change = Partial<CheckDraft>;
export type ShopCheckState = ReturnType<typeof useShopCheck>;

const isAbort = (error: unknown) => (error as Error).name === 'AbortError';

function findMissingInput({ mode, chart, type, sizes, page }: CheckDraft) {
  if (mode === 'chart' && !/\d/.test(chart)) {
    return 'Paste the size chart';
  }
  if (mode === 'link' && !page) {
    return null;
  }
  if (!type) {
    return 'Choose the type';
  }

  return parseSizes(sizes).length ? null : 'Add a size';
}

function useCheckDraft(product: ShopProduct) {
  const { state } = useApp();
  const [draft, setDraft] = useState(
    () => getKeptDraft(product.url) ?? createDraft(state, product),
  );

  useEffect(() => keepDraft(draft), [draft]);

  const change = (changes: Change) => setDraft(current => ({ ...current, ...changes }));
  return { state, draft, change };
}

export function useShopCheck(product: ShopProduct, isNew: boolean) {
  const { state, draft, change } = useCheckDraft(product);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);

  const check = async () => {
    const missing = findMissingInput(draft);

    if (missing) {
      setError(missing);
      return;
    }

    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setError('');
    change({ readFits: null, selectedIndex: null });

    try {
      const readFits = await readDraft(draft, {
        state,
        signal: controller.signal,
        onProgress: setProgress,
        onChange: change,
      });

      change({ readFits });
    } catch (failure) {
      if (!isAbort(failure)) {
        setError((failure as Error).message);
      }
    } finally {
      if (running.current === controller) {
        setProgress('');
      }
    }
  };

  useEffect(() => {
    if (isNew && !draft.page) {
      void check();
    }

    return () => running.current?.abort();
  }, []);

  const changeType = (type: GarmentType) => {
    setError('');

    change({
      type,
      sizes: suggestSizes(state, type, draft.page?.sizes),
      typedFits: {},
      readFits: null,
      selectedIndex: null,
    });
  };

  const closeChart = () => {
    running.current?.abort();
    setError('');
    change({ mode: 'link', readFits: null, selectedIndex: null });
  };

  return { draft, change, check, changeType, closeChart, progress, error };
}
