import { useRef, useState } from 'react';
import type { Draft, Item } from '../../../../../domain/types.ts';
import { watchLeaving } from '../../../lib/route.ts';
import { findPlaceAfterSaving } from '../../first-outfit/after-saving.ts';
import { getReviewLink, listWaiting } from '../drafts/draft-words.ts';
import type { Drafts } from '../drafts/use-drafts.ts';

type Decision = () => Promise<Item | boolean | null>;
export type GoOnAfter = (decide: Decision) => Promise<void>;

const openReview = (draft?: Draft) => location.replace(draft ? getReviewLink(draft.id) : '#add');

export function useReview(id: string, { state }: Drafts) {
  const found = state.drafts.find(draft => draft.id === id);
  const lastFound = useRef(found);
  const [isLeaving, setIsLeaving] = useState(false);

  if (found) {
    lastFound.current = found;
  }

  const stored = isLeaving && lastFound.current?.id === id ? lastFound.current : undefined;
  const waiting = listWaiting(state.drafts);
  const index = waiting.findIndex(draft => draft.id === id);
  const step = (deadline: number) =>
    openReview(waiting[(index + deadline + waiting.length) % waiting.length]);

  const goOnAfter: GoOnAfter = async decide => {
    const next = waiting[index + 1] ?? waiting[index - 1];
    const hasLeft = watchLeaving();
    setIsLeaving(true);
    const result = await decide();
    setIsLeaving(false);

    if (!result || hasLeft()) {
      return;
    }

    const place = result !== true && findPlaceAfterSaving(state, [result]);

    if (place && (place === 'welcome' || !next)) {
      location.replace(`#${place}`);
    } else if (next || result === true) {
      openReview(next);
    } else {
      location.replace(`#item-${encodeURIComponent(result.id)}`);
    }
  };

  return { draft: found ?? stored, index, count: waiting.length, step, goOnAfter };
}
