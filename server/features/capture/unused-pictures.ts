import { DAY } from '../../../domain/time.ts';
import type { ItemPhotos } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { getLabelPages } from './draft-label.ts';

const MINUTE = 6e4;
const AFTER_UNDO = 12 * MINUTE;
const OLD = 7 * DAY;

export function deletePicturesLater({ jobs }: AppContext, photos: ItemPhotos | undefined) {
  if (!photos) {
    return;
  }

  const { front, back, texture, cut, shop, more = [] } = photos;
  const ids = [front, back, texture, ...getLabelPages(photos), cut, shop, ...more].filter(
    id => !!id,
  );
  if (ids.length) {
    jobs.add('media.drop', { ids }, { at: Date.now() + AFTER_UNDO });
  }
}

async function dropUnused({ store, media }: AppContext, ids: string[]): Promise<number> {
  if (!ids.length) {
    return 0;
  }

  const used = store.getPictureReferences(['media.drop']);
  let removed = 0;

  for (const id of ids) {
    if (!used.includes(id)) {
      await media.remove(id);
      removed++;
    }
  }

  return removed;
}

export const deleteOldPictures = (context: AppContext, now = Date.now()) =>
  dropUnused(context, context.media.getOldRows(now - OLD));

export function getUnusedPictures(context: AppContext) {
  context.jobs.on(
    'media.drop',
    async ({ ids }: { ids: string[] }) => {
      await dropUnused(context, ids);
    },
    { lane: 'tidy' },
  );

  context.jobs.schedule(DAY, () => deleteOldPictures(context), 10 * MINUTE);
}
