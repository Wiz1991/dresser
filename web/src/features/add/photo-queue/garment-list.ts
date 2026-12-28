import { create } from 'zustand';
import {
  deleteGarment,
  deletePictures,
  type PictureCopy,
  saveGarment,
  savePicture,
} from './browser-store.ts';
import { listPhotos, type QueuedGarment, type QueuedPhoto, type ShotSlot } from './queue-types.ts';

const URL_LIFETIME = 30_000;

export const useQueue = create<QueuedGarment[]>(() => []);
export const listGarments = useQueue.getState;
export const setGarments = (garments: QueuedGarment[]) => useQueue.setState(garments, true);

export const findGarment = (id: string) => listGarments().find(garment => garment.id === id);

export const findOpenGarment = (list = listGarments()) => list.find(garment => !garment.closed);

export function updateGarment(id: string, changes: Partial<QueuedGarment>) {
  setGarments(
    listGarments().map(garment => (garment.id === id ? { ...garment, ...changes } : garment)),
  );

  const changed = findGarment(id);
  if (changed) {
    saveGarment(changed);
  }
}

export function findPhoto(garmentId: string, photoId: string): QueuedPhoto | undefined {
  const garment = findGarment(garmentId);
  return garment && listPhotos(garment).find(({ id }) => id === photoId);
}

export function updatePhoto(
  garmentId: string,
  photoId: string,
  changes: Partial<QueuedPhoto>,
): boolean {
  const garment = findGarment(garmentId);
  const slots = Object.keys(garment?.shots ?? {}) as ShotSlot[];
  const slot = slots.find(taken => garment!.shots[taken]?.id === photoId);
  if (!garment || !slot) {
    return false;
  }

  const photo = { ...garment.shots[slot]!, ...changes };
  updateGarment(garmentId, { shots: { ...garment.shots, [slot]: photo } });
  return true;
}

const removedIds = new Set<string>();
export const wasRemoved = (id: string) => removedIds.has(id);

export function removeGarment(id: string) {
  removedIds.add(id);
  const garment = findGarment(id);
  const photos = garment ? listPhotos(garment) : [];
  setGarments(listGarments().filter(other => other.id !== id));
  deleteGarment(id);
  deletePictures(photos.map(photo => photo.id));
  setTimeout(() => photos.forEach(({ url }) => url && URL.revokeObjectURL(url)), URL_LIFETIME);
}

export function keepPicture(photoId: string, copy: PictureCopy, picture: Blob) {
  savePicture(photoId, copy, picture, () => {
    const photo = listGarments()
      .flatMap(listPhotos)
      .find(({ id }) => id === photoId);

    return copy === 'f' ? !!photo?.file : !!photo;
  });
}
