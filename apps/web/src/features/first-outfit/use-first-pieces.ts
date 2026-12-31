import '../add/photo-queue/restore-queue.ts';
import type { Draft, Item } from '@komoda/domain/types.ts';
import { useEffect } from 'react';
import { getAloneUrl } from '../../lib/garment.ts';
import { findPictureId, PLAIN } from '../add/DraftPicture.tsx';
import { suggestDraftName } from '../add/drafts/draft-words.ts';
import { isSaveable } from '../add/drafts/save-rules.ts';
import { useDrafts } from '../add/drafts/use-drafts.ts';
import { useQueue } from '../add/photo-queue/garment-list.ts';
import type { QueuedGarment } from '../add/photo-queue/queue-types.ts';
import { removeSentGarments, sendWaiting } from '../add/photo-queue/send-photos.ts';
import { findProblemShot, getFirstPicture } from '../add/use-progress.ts';
import { canMakeOutfit, pickOutfit } from './pick-outfit.ts';

export interface PhotographedPiece {
  id: string;
  state: 'reading' | 'held' | 'ready' | 'unclear';
  picture?: string;
  item: Partial<Item>;
  draft?: Draft;
  garment?: QueuedGarment;
}

const describeQueued = (garment: QueuedGarment): PhotographedPiece => ({
  id: garment.id,
  state: garment.stuck || findProblemShot(garment) ? 'held' : 'reading',
  picture: getFirstPicture(garment),
  item: {},
  garment,
});

function getDraftState(draft: Draft, item: Partial<Item>) {
  if (draft.state === 'working') {
    return 'reading';
  }

  return isSaveable(draft, item) ? 'ready' : 'unclear';
}

function describeDraft(draft: Draft, item: Partial<Item>): PhotographedPiece {
  const pictureId = findPictureId(item);

  return {
    id: draft.id,
    state: getDraftState(draft, item),
    picture: pictureId && getAloneUrl(pictureId, 640),
    item,
    draft,
  };
}

const toItem = ({ id, item }: PhotographedPiece) =>
  ({ ...PLAIN, ...item, id, name: item.name || suggestDraftName(item) }) as Item;

export function useFirstPieces() {
  const drafts = useDrafts();
  const { items, drafts: listed } = drafts.state;
  const queue = useQueue();
  useEffect(() => sendWaiting(), []);
  useEffect(() => removeSentGarments(listed), [listed]);

  const read = listed
    .filter(draft => draft.from === 'photos')
    .sort((a, b) => a.created - b.created)
    .map(draft => describeDraft(draft, drafts.getItem(draft)));

  const queued = queue
    .filter(({ closed, draft }) => closed && !listed.some(({ id }) => id === draft))
    .map(describeQueued);

  const pieces = [...read, ...queued];
  const ready = pieces.filter(({ state }) => state === 'ready');
  const clothes = [...items, ...ready.map(toItem)];

  return {
    drafts,
    pieces,
    clothes,
    outfit: pickOutfit(clothes),
    isEnough: canMakeOutfit(clothes),
    reading: pieces.filter(({ state }) => state === 'reading'),
    unclear: pieces.find(({ state }) => state === 'unclear'),
    ready: ready.flatMap(({ draft }) => draft ?? []),
  };
}

export type FirstPieces = ReturnType<typeof useFirstPieces>;
