import { findItems } from '../../../../domain/clothes/find-items.ts';
import type { State } from '../../../../domain/types.ts';
import type { AssistantAction } from './action.ts';

export interface Piece {
  words: string;
  ids?: string[];
}

export type Choice = { id: string } | { ids: string[] };

const POINTS = /^(?:it|this|that|them|these|those|(?:this|that) (?:one|thing|piece)|these ones)$/i;
const MOST_CANDIDATES = 6;

export const needsCertainty = (action: AssistantAction) =>
  action.do === 'delete' || (action.do === 'set' && !!action.home);

export function chooseGarment(
  state: State,
  piece: Piece,
  action: AssistantAction,
  about?: string,
): Choice | null {
  const isOwned = (id: string) => state.items.some(item => item.id === id);
  const words = piece.words.trim();
  const topic = about && isOwned(about) ? about : null;
  if (topic && POINTS.test(words)) {
    return { id: topic };
  }

  const isForHome = action.do === 'wear' && action.home;
  const found = findItems(words, state.items, isForHome ? { home: state.settings.homeSet } : {});
  const hits = found.hits.map(hit => hit.item.id);
  const suggested = [...new Set((piece.ids ?? []).filter(isOwned))];
  const isTopicMeant = !!topic && hits.includes(topic);
  const mayGuess = !needsCertainty(action);

  if (isTopicMeant && mayGuess && suggested.every(id => id === topic)) {
    return { id: topic };
  }
  if (found.sure && (!suggested.length || suggested[0] === hits[0])) {
    return { id: hits[0] };
  }

  const isUnexplained = !found.sure && (!hits.length || found.missed.length > 0);
  if (suggested.length === 1 && mayGuess && isUnexplained) {
    return { id: suggested[0] };
  }

  const candidates = [...new Set([...(isTopicMeant ? [topic] : []), ...suggested, ...hits])];
  return candidates.length ? { ids: candidates.slice(0, MOST_CANDIDATES) } : null;
}
