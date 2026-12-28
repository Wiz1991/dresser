import { type QueuedGarment } from '../photo-queue/queue-types.ts';

export function PhotoCount({ garment }: { garment?: QueuedGarment }) {
  const count = Object.keys(garment?.shots ?? {}).length;

  return (
    <>
      {count} {count === 1 ? 'photo' : 'photos'}
    </>
  );
}
