import '../add/photo-queue/restore-queue.ts';
import { useEffect } from 'react';
import type { Draft, Item } from '../../../../domain/types.ts';
import { getAloneUrl } from '../../lib/garment.ts';
import { findPictureId } from '../add/DraftPicture.tsx';
import { isSaveable } from '../add/drafts/save-rules.ts';
import { useDrafts } from '../add/drafts/use-drafts.ts';
import { useQueue } from '../add/photo-queue/garment-list.ts';
import type { QueuedGarment } from '../add/photo-queue/queue-types.ts';
import { removeSentGarments, sendWaiting } from '../add/photo-queue/send-photos.ts';
import { findProblemShot, getFirstPicture } from '../add/use-progress.ts';
import { canMakeOutfit, fillPlaces, type NewPiece } from './places.ts';

export interface PhotographedPiece extends NewPiece {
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
    type: item.type,
    state: getDraftState(draft, item),
    picture: pictureId && getAloneUrl(pictureId, 640),
    item,
    draft,
  };
}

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
  const readyKinds = ready.flatMap(({ type }) => (type ? [{ type }] : []));

  return {
    drafts,
    pieces,
    filled: fillPlaces(items, pieces),
    isReading: pieces.some(({ state }) => state === 'reading'),
    isEnough: canMakeOutfit([...items, ...readyKinds]),
    ready: ready.flatMap(({ draft }) => draft ?? []),
  };
}

export type FirstPieces = ReturnType<typeof useFirstPieces>;
