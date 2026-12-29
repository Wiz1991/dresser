import type { Item, State } from '../../../../domain/types.ts';
import { findShownPhoto, getAloneUrl, getMediaUrl } from '../garment.ts';

const CACHE = 'dresser-media';
const WIDTH = 480;
const LABEL_WIDTH = 960;
const MOST_PICTURES = 2000;
const MOST_TRY_ONS = 12;
const AT_ONCE = 2;
const START_AFTER = 3000;

const isPhotoId = (id: unknown): id is string => typeof id === 'string' && id.length > 0;

const listProductPictures = ({ photos: { flat, shop } }: Item) => [flat, shop].filter(isPhotoId);

function listOtherPhotos({ photos }: Item) {
  const { front, back, texture, more = [] } = photos;
  return [front, back, texture, ...more].filter(isPhotoId);
}

export function listPicturesToKeep({ items, tryons }: Pick<State, 'items' | 'tryons'>): string[] {
  const shown = items.flatMap(item => findShownPhoto(item) ?? []);
  const labels = items.map(item => item.photos.label).filter(isPhotoId);
  const triedOn = tryons.map(tried => tried.media).filter(isPhotoId);

  const urls = [
    ...shown.map(({ id }) => getAloneUrl(id, WIDTH)),
    ...labels.map(id => getMediaUrl(id, LABEL_WIDTH)),
    ...items.flatMap(listProductPictures).map(id => getAloneUrl(id, WIDTH)),
    ...items.flatMap(listOtherPhotos).map(id => getMediaUrl(id, WIDTH)),
    ...triedOn.slice(0, MOST_TRY_ONS).map(id => getMediaUrl(id, WIDTH)),
  ];

  return [...new Set(urls)].slice(0, MOST_PICTURES);
}

async function listMissing(urls: string[]) {
  const cache = await caches.open(CACHE);
  const stored = new Set((await cache.keys()).map(({ url }) => url.slice(location.origin.length)));
  return urls.filter(url => !stored.has(url));
}

async function fetchAll(urls: string[]) {
  const left = [...urls];

  const fetchNext = async () => {
    for (let url = left.shift(); url; url = left.shift()) {
      const answer = await fetch(url, { priority: 'low' });
      await answer.blob();
    }
  };

  await Promise.all(Array.from({ length: AT_ONCE }, fetchNext));
}

const wantsLittleData = () =>
  !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

let timer = 0;
let isBusy = false;
let doneFor = '';

export function cachePictures(state: State) {
  if (!navigator.serviceWorker?.controller || wantsLittleData()) {
    return;
  }

  clearTimeout(timer);

  timer = window.setTimeout(async () => {
    const urls = listPicturesToKeep(state);
    const requested = urls.join();
    if (isBusy || requested === doneFor) {
      return;
    }

    isBusy = true;

    try {
      await fetchAll(await listMissing(urls));
      doneFor = requested;
    } catch {}

    isBusy = false;
  }, START_AFTER);
}
