import { useEffect, useRef, useState } from 'react';
import { TYPES } from '../../../../domain/clothes/kinds.ts';
import type { BodyChart, GarmentType } from '../../../../domain/types.ts';
import { type GarmentFit, type ShopPage, type State } from '../../../../domain/types.ts';
import type { RequestError } from '../../lib/api.ts';
import { api } from '../../lib/api.ts';
import { type Sized } from '../../lib/fitcheck/best-size.ts';
import { canCheckFit } from '../../lib/fitcheck/reference.ts';
import { parseSizes, pickSizes } from '../../lib/fitcheck/sizes.ts';
import { isCalm } from '../../lib/motion/play.ts';
import { completeLink, looksLikeLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import {
  type CheckDraft,
  type CheckedPage,
  createDraft,
  findUsualSize,
  getKeptDraft,
  saveDraft,
} from './check-draft.ts';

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

async function readProductPage(url: string, state: State, signal: AbortSignal) {
  const answer = await askForSizes({ url }, signal);
  const type = answer.type && canCheckFit({ type: answer.type }) ? answer.type : undefined;
  const sizes = answer.sizes ?? [];

  const change = {
    page: { url, type, sizes, note: answer.note, about: answer.about },
    name: answer.name ?? '',
    typedFits: {},
    ...(type && { type, sizes: pickSizes(findUsualSize(state, type), sizes).join(', ') }),
  } satisfies Partial<CheckDraft>;

  return { change, isOtherThing: !!answer.type && !type };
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
): Promise<Sized[] | string> {
  const isLink = begin.mode === 'link';
  const url = completeLink(begin.url);
  let draft = begin;

  if (isLink && draft.page?.url !== url) {
    onProgress('Reading');
    const { change, isOtherThing } = await readProductPage(url, state, signal);
    onChange(change);
    draft = { ...draft, ...change };

    if (isOtherThing) {
      return 'Only clothes can be checked';
    }
  }

  const sizes = parseSizes(draft.sizes);
  const note = isLink ? draft.page?.note : undefined;
  if (note && !draft.page?.type) {
    return (sizes.length ? sizes : ['']).map(size => ({ size, note }));
  }
  if (isLink && !draft.page?.type) {
    return 'Choose the type';
  }
  if (!sizes.length) {
    return 'Add a size';
  }

  return readSizeFits(
    isLink ? { url } : { text: draft.chart },
    { type: draft.type, sizes },
    { signal, onStart: size => onProgress(`Reading ${size}`) },
  );
}

interface CheckError {
  text: string;
  code?: string;
}

type Change = Partial<CheckDraft>;
export type ShopCheckState = ReturnType<typeof useShopCheck>;

const isAbort = (error: unknown) => (error as Error).name === 'AbortError';

function findMissingInput({ mode, url, chart }: CheckDraft) {
  if (mode === 'link' && !looksLikeLink(url)) {
    return 'Paste a product link';
  }

  return mode === 'chart' && !/\d/.test(chart) ? 'Paste the size chart' : null;
}

function getCheckedPage({ mode, url, page }: CheckDraft): CheckedPage | null {
  return mode === 'link' && page?.url === completeLink(url) ? page : null;
}

function scrollTo(element: HTMLElement | null) {
  element?.scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'nearest' });
}

function useCheckDraft() {
  const { state } = useApp();
  const [draft, setDraft] = useState(() => getKeptDraft() ?? createDraft(state));
  const change = (changes: Change) => setDraft(current => saveDraft({ ...current, ...changes }));
  return { state, draft, change };
}

export function useShopCheck() {
  const { state, draft, change } = useCheckDraft();
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<CheckError | null>(null);
  const running = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => setError(null), [draft.mode]);

  const isLink = draft.mode === 'link';
  const url = completeLink(draft.url);
  const page = getCheckedPage(draft);
  const isTypeKnown = !isLink || !!page?.type;

  const showResult = (readFits: Sized[]) => {
    change({ readFits, selectedIndex: null });
    setTimeout(() => scrollTo(resultRef.current), 60);
  };

  const check = async (changes: Change = {}) => {
    const next = { ...draft, ...changes };
    const missing = findMissingInput(next);

    if (missing) {
      setError({ text: missing });
      return;
    }

    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setError(null);
    change({ ...changes, readFits: null });

    try {
      const result = await readDraft(next, {
        state,
        signal: controller.signal,
        onProgress: setProgress,
        onChange: change,
      });

      if (typeof result === 'string') {
        setError({ text: result });
      } else {
        showResult(result);
      }
    } catch (failure) {
      if (!isAbort(failure)) {
        setError({ text: (failure as Error).message, code: (failure as RequestError).code });
      }
    } finally {
      if (running.current === controller) {
        setProgress('');
      }
    }
  };

  const changeType = (type: GarmentType) => {
    const isOtherPart = !isTypeKnown || TYPES[type].slot !== TYPES[draft.type].slot;
    const usualSize = findUsualSize(state, type);

    const changes: Change = {
      type,
      typedFits: {},
      readFits: null,
      selectedIndex: null,
      ...(isOtherPart && { sizes: pickSizes(usualSize, page?.sizes ?? []).join(', ') }),
      ...(page && { page: { ...page, type } }),
    };

    if (page) {
      check(changes);
    } else {
      change(changes);
    }
  };

  return { draft, change, check, changeType, url, page, isTypeKnown, progress, error, resultRef };
}
