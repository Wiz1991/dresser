import { AppError } from '../../../domain/app-error.ts';
import type { Deal, Item, TryOn } from '../../../domain/types.ts';
import { NOT_HERE } from '../../ai/failures.ts';
import { hasPictures, type Model } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { getBestPhoto } from './try-on/body-photo.ts';
import { findItem, getGarmentPicture, getLayers, getRefusal } from './try-on/outfit.ts';
import { pickModel } from './try-on-model.ts';

export const NOT_YET = {
  adult: () =>
    new AppError(
      409,
      'confirm_adult',
      'First confirm that the photos show you, and that you are an adult.',
    ),
  photo: () => new AppError(409, 'no_photo', 'Add a photo of yourself, head to toe, first.'),
  key: () => new AppError(409, 'no_images', NOT_HERE),
};

export function requireAdult({ store }: AppContext) {
  if (store.getSettings().adultConfirmed !== true) {
    throw NOT_YET.adult();
  }
}

export async function orderFindTryOn(context: AppContext, key: string): Promise<TryOn> {
  const { store } = context;
  const find = store.getOrFail('deal', key);
  const busy = store.getAll('tryon').find(tryOn => tryOn.deal === key && tryOn.state === 'working');
  if (busy) {
    return busy;
  }

  const photo = getReadyPhoto(context, find);
  const { own, model } = chooseOutfit(context, find, photo);

  const order = store.change(() => {
    for (const old of store.getAll('tryon')) {
      if (old.deal === key && old.state === 'failed') {
        store.delete('tryon', old.id);
      }
    }

    const made: TryOn = {
      id: createId('t'),
      ids: own.map(item => item.id),
      deal: key,
      photo,
      state: 'working',
      step: 'Waiting to start',
      model: model.id,
      created: Date.now(),
    };

    store.save('deal', { ...store.getOrFail('deal', key), tryon: made.id });
    return store.save('tryon', made);
  }).data!;

  context.jobs.add('tryon', { id: order.id }, { key: 'tryon:' + order.id, at: 1 });
  return order;
}

function getReadyPhoto(context: AppContext, find: Deal): string {
  if (find.state === 'hidden') {
    throw new AppError(409, 'discarded', 'You discarded this one.');
  }

  requireAdult(context);

  if (!hasPictures()) {
    throw NOT_YET.key();
  }

  const photo = getBestPhoto(context.store.getAll('bodyphoto'));
  if (!photo) {
    throw NOT_YET.photo();
  }
  if (!find.image) {
    throw new AppError(422, 'no_picture', 'The shop gave no picture of this one.');
  }

  return photo.id;
}

interface Outfit {
  items: Item[];
  own: Item[];
  model: Model;
}

function chooseOutfit(context: AppContext, find: Deal, photo: string): Outfit {
  const found = findItem(find);
  const no = getRefusal([found]);
  if (no) {
    throw no;
  }

  const order = { deal: find.id, photo };
  const own = (find.with ?? []).map(itemId => context.store.get('item', itemId));

  if (own.length && own.every(item => item && getGarmentPicture(item))) {
    const items = getLayers([...(own as Item[]), found]);
    const model = getRefusal(items) ? null : pickModel(context, items, order);
    if (model && model.refs > items.length) {
      return { items, own: items.filter(item => item !== found), model };
    }
  }

  return { items: [found], own: [], model: pickModel(context, [found], order) };
}
