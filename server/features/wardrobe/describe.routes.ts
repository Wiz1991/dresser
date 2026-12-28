// What a garment looks like, in a sentence somebody would use to point at it: "washed-out dark grey, with a band print". It is written once, after the garment was added,
// so that the assistant finds a piece by talking about it. The same look at the picture says which styles it belongs to.
import sharp from 'sharp';
import { getSlot } from '../../../domain/clothes/kinds.ts';
import { AppError } from '../../../domain/fail.ts';
import type { Item } from '../../../domain/types.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext, FeatureModule } from '../../context.ts';
import type { Store } from '../../database/store/store.ts';
import { runAfterChanges } from '../../jobs/after-changes.ts';
import type { Media } from '../../storage/media.ts';
import { type Description, describeGarments, NOTHING_SEEN } from './describer.agent.ts';

const AT_ONCE = 6;

/** The picture to look at. A photo of one's own shows the real shade; from a shop, the one with only the garment. */
const pictureToRead = ({ photos }: Item) =>
  (photos.shown === 'shop' && photos.shop) ||
  photos.front ||
  photos.cut ||
  photos.shop ||
  photos.flat;

/** What the description depends on. A cut-out made later from the same photo changes nothing. */
const sourcePicture = ({ photos }: Item) =>
  photos.front ?? photos.shop ?? photos.cut ?? photos.flat;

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
    // the service did not answer several times
    dead: () => work.pause(),
  });

  const work = runAfterChanges(
    context,
    'item.look',
    () => hasAI() && store.getAll('item').some(needsLook),
  );
};

interface Photographed {
  item: Item;
  picture: Buffer;
}

/** Goes on until nothing is left to describe. Every garment is tried once in a run. */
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
        return; // no money left or no model that sees: later is soon enough
      }
      // one of them cannot be described: one by one, and the one it was is not asked about again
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

/** Leaves out the garments whose picture cannot be read. */
async function withPictures(media: Media, items: Item[]): Promise<Photographed[]> {
  const pictures = await Promise.all(items.map(item => smallPicture(media, item)));
  return items.flatMap((item, index) => {
    const picture = pictures[index];
    return picture ? [{ item, picture }] : [];
  });
}

async function smallPicture(media: Media, item: Item): Promise<Buffer | null> {
  try {
    return await sharp(await media.read(pictureToRead(item)!))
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
      if (current && needsLook(current) && sourcePicture(current) === sourcePicture(item)) {
        store.save('item', described(current, descriptions[index]));
      }
    }
  });
}

/** A description that is there already stays, and so do styles that somebody chose or that follow from the kind of garment. */
function described(item: Item, { look, styles, labels }: Description): Item {
  const next = { ...item, look: item.look ?? look, labels: item.labels ?? labels };
  const canSetStyles = !item.styles && !item.home && !item.sport && getSlot(item) !== 'base';
  if (!canSetStyles || !styles.length) {
    return next;
  }
  return { ...next, styles, src: { ...item.src, styles: 'photo' } };
}
