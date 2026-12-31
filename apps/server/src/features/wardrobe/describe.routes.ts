import { AppError } from '@komoda/domain/app-error.ts';
import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import type { Item } from '@komoda/domain/types.ts';
import { openImage } from '@komoda/images/open-image.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext, FeatureModule } from '../../context.ts';
import type { Store } from '../../database/store/store.ts';
import { runAfterChanges } from '../../jobs/after-changes.ts';
import type { Media } from '../../storage/media.ts';
import { type Description, describeGarments, NOTHING_SEEN } from './describer.agent.ts';

const AT_ONCE = 6;

const pictureToRead = ({ photos }: Item) =>
  (photos.shown === 'shop' && photos.shop) ||
  photos.front ||
  photos.cut ||
  photos.back ||
  photos.shop ||
  photos.flat;

const getSourcePicture = ({ photos }: Item) =>
  photos.front ?? photos.shop ?? photos.cut ?? photos.flat ?? photos.back;

const needsLook = (item: Item) =>
  (item.look === undefined || item.labels === undefined) && !!pictureToRead(item);

export const describeRoutes: FeatureModule = context => {
  const { app, store, jobs } = context;
  let isClosing = false;

  app.addHook('onClose', async () => {
    isClosing = true;
  });

  jobs.on('item.look', () => describeAll(context, () => isClosing), {
    lane: 'look',
    tries: 3,
    dead: () => work.pause(),
  });

  const work = runAfterChanges(
    context,
    'item.look',
    () => hasAI(context) && store.getAll('item').some(needsLook),
  );
};

interface Photographed {
  item: Item;
  picture: Buffer;
}

async function describeAll(context: AppContext, isClosing: () => boolean) {
  const { store, media } = context;
  const tried = new Set<string>();
  let leftToAskAlone = 0;

  while (!isClosing()) {
    const batch = store
      .getAll('item')
      .filter(item => needsLook(item) && !tried.has(item.id))
      .slice(0, leftToAskAlone > 0 ? 1 : AT_ONCE);

    leftToAskAlone--;

    if (!batch.length) {
      return;
    }

    for (const item of batch) {
      tried.add(item.id);
    }

    const garments = await withPictures(media, batch);
    if (!garments.length) {
      continue;
    }

    let descriptions: Description[];

    try {
      descriptions = await describeGarments(context, garments);
    } catch (error) {
      if (!(error instanceof AppError) || error.code === 'ai_down') {
        throw error;
      }
      if (error.code !== 'unreadable') {
        return;
      }

      if (garments.length > 1) {
        leftToAskAlone = garments.length;

        for (const { item } of garments) {
          tried.delete(item.id);
        }

        continue;
      }

      descriptions = [NOTHING_SEEN];
    }

    saveDescriptions(store, garments, descriptions);
  }
}

async function withPictures(media: Media, items: Item[]): Promise<Photographed[]> {
  const pictures = await Promise.all(items.map(item => getSmallPicture(media, item)));

  return items.flatMap((item, index) => {
    const picture = pictures[index];
    return picture ? [{ item, picture }] : [];
  });
}

async function getSmallPicture(media: Media, item: Item): Promise<Buffer | null> {
  try {
    return await openImage(await media.read(pictureToRead(item)!))
      .resize(768, 768, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}

function saveDescriptions(store: Store, garments: Photographed[], descriptions: Description[]) {
  store.change(() => {
    for (const [index, { item }] of garments.entries()) {
      const current = store.get('item', item.id);
      if (current && needsLook(current) && getSourcePicture(current) === getSourcePicture(item)) {
        store.save('item', describeItem(current, descriptions[index]));
      }
    }
  });
}

function describeItem(item: Item, { look, styles, labels }: Description): Item {
  const next = { ...item, look: item.look ?? look, labels: item.labels ?? labels };
  const canSetStyles = !item.styles && !item.home && !item.sport && getSlot(item) !== 'base';
  if (!canSetStyles || !styles.length) {
    return next;
  }

  return { ...next, styles, src: { ...item.src, styles: 'photo' } };
}
