import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { createId, mapPhotos, type QueuedGarment } from './queue-types.ts';

interface StoredPicture {
  bytes: ArrayBuffer;
  type: string;
}

export type PictureCopy = 'f' | 's';

const DATABASE = 'dresser-queue';
const GARMENTS = 'g';
const PICTURES = 'p';

interface Stores extends DBSchema {
  [GARMENTS]: { key: string; value: QueuedGarment };
  [PICTURES]: { key: string; value: StoredPicture };
}

export const TAB_ID = createId();

let isSafe = true;
export const isKeptSafe = () => isSafe;

let database: Promise<IDBPDatabase<Stores> | null> | null = null;

function openDatabase() {
  database ??= openDB<Stores>(DATABASE, 1, {
    upgrade(opened) {
      opened.createObjectStore(GARMENTS, { keyPath: 'id' });
      opened.createObjectStore(PICTURES);
    },
  }).catch(() => {
    isSafe = false;
    return null;
  });

  return database;
}

async function askStore<Result>(
  ask: (opened: IDBPDatabase<Stores>) => Promise<Result>,
): Promise<Result | undefined> {
  const opened = await openDatabase();

  try {
    return opened ? await ask(opened) : undefined;
  } catch {
    isSafe = false;
    return undefined;
  }
}

export function saveGarment(garment: QueuedGarment) {
  const shots = mapPhotos(garment, photo => ({
    ...photo,
    url: undefined,
    file: undefined,
    small: undefined,
  }));

  return askStore(opened => opened.put(GARMENTS, { ...garment, tab: TAB_ID, shots }));
}

export const deleteGarment = (id: string) => askStore(opened => opened.delete(GARMENTS, id));

export const loadGarments = async (): Promise<QueuedGarment[]> =>
  (await askStore(opened => opened.getAll(GARMENTS))) ?? [];

let writing = Promise.resolve();

export function savePicture(
  photoId: string,
  copy: PictureCopy,
  picture: Blob,
  isStillNeeded: () => boolean,
) {
  writing = writing.then(async () => {
    if (!isStillNeeded()) {
      return;
    }

    try {
      const bytes = await picture.arrayBuffer();

      await askStore(opened =>
        opened.put(PICTURES, { bytes, type: picture.type }, `${photoId}.${copy}`),
      );
    } catch {
      isSafe = false;
    }
  });
}

export function deletePictures(photoIds: string[]) {
  writing = writing.then(async () => {
    for (const id of photoIds) {
      await askStore(opened => opened.delete(PICTURES, IDBKeyRange.bound(`${id}.`, `${id}.~`)));
    }
  });
}

export function deleteOriginal(photoId: string) {
  writing = writing.then(async () => {
    await askStore(opened => opened.delete(PICTURES, `${photoId}.f`));
  });
}

export async function loadPicture(photoId: string, copy: PictureCopy): Promise<Blob | undefined> {
  const stored = await askStore(opened => opened.get(PICTURES, `${photoId}.${copy}`));
  return stored?.bytes ? new Blob([stored.bytes], { type: stored.type }) : undefined;
}

export async function listPictureIds(): Promise<string[]> {
  const keys = (await askStore(opened => opened.getAllKeys(PICTURES))) ?? [];
  return [...new Set(keys.map(key => String(key).split('.')[0]))];
}
