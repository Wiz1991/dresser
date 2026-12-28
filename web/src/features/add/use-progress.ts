import type { Draft } from '../../../../domain/types.ts';
import { useQueue } from './photo-queue/garment-list.ts';
import { listSlots, type QueuedGarment } from './photo-queue/queue-types.ts';
import { allowShot } from './photo-queue/take-photos.ts';
import { needsDecision } from './photos/shot-words.ts';

export const findProblemShot = (garment: QueuedGarment) =>
  listSlots(garment).find(slot => needsDecision(garment.shots[slot]));

export const getFirstPicture = (garment: QueuedGarment) =>
  listSlots(garment)
    .map(slot => garment.shots[slot]?.url)
    .find(Boolean);

export type Progress = ReturnType<typeof useProgress>;

export function useProgress(drafts: Draft[]) {
  const queue = useQueue();
  const finished = queue.filter(garment => garment.closed && !garment.draft);
  const isHeld = (garment: QueuedGarment) => garment.stuck || findProblemShot(garment);
  const isListed = (id: string) => drafts.some(draft => draft.id === id);

  return {
    held: finished.filter(isHeld),
    going: finished.filter(garment => !isHeld(garment)),
    reading: drafts.filter(draft => draft.state === 'working'),
    justSent: queue.filter(({ draft }) => draft && !isListed(draft)),
    open: queue.find(garment => !garment.closed && Object.keys(garment.shots).length),
  };
}

export const listAllowable = (held: QueuedGarment[]) =>
  held.filter(garment => {
    const kind = findProblemShot(garment);
    return !garment.stuck && kind && garment.shots[kind]?.state === 'ask';
  });

export function allowAll(held: QueuedGarment[]) {
  for (const garment of listAllowable(held)) {
    allowShot(garment.id, findProblemShot(garment)!);
  }
}
