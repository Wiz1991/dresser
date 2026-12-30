import { useEffect, useRef, useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';
import { uploadMedia } from '../../lib/upload-media.ts';

export type PhotoKind = 'front' | 'back' | 'texture' | 'label';

const READING_COLOUR = 'Reading the colour';
const LONGEST_WAIT = 90_000;
const MOST_LABEL_PHOTOS = 6;
const MOST_BESIDE = 12;

export const getLabelPhotos = ({ photos }: Pick<Item, 'photos'>) =>
  [photos.label, ...(photos.labelMore ?? [])].filter(id => !!id) as string[];

export function usePhotoUpload(item: Item) {
  const { submitChange, showToast } = useApp();
  const [step, setStep] = useState('');
  const photoSavedAt = useRef(0);
  const { updated } = item;
  const address = `/api/items/${item.id}`;

  useEffect(() => {
    if (step !== READING_COLOUR) {
      return;
    }

    if (updated > photoSavedAt.current) {
      setStep('');
      return;
    }

    const timer = setTimeout(() => setStep(''), LONGEST_WAIT);
    return () => clearTimeout(timer);
  }, [step, updated]);

  const readLabel = async ([media, ...more]: string[]) => {
    setStep('Reading label');
    await submitChange('POST', `${address}/label`, { media, more }, 'Label read');
    setStep('');
  };

  const keepPhoto = async (kind: PhotoKind, media: string) => {
    const isSaved = await submitChange<Item>(
      'PATCH',
      address,
      { photos: { [kind]: media } },
      'Photo added',
    );

    if (!isSaved || kind !== 'front') {
      setStep('');
      return;
    }

    photoSavedAt.current = isSaved.data?.updated ?? updated;
    setStep(READING_COLOUR);

    if (!(await submitChange('POST', `${address}/cutout`, {}))) {
      setStep('');
    }
  };

  const saving = async (save: () => Promise<void>) => {
    setStep('Saving');

    try {
      await save();
    } catch (error) {
      setStep('');
      showToast((error as Error).message, { bad: true });
    }
  };

  const sendAll = (kind: PhotoKind, files: File[]) =>
    Promise.all(files.map(file => uploadMedia(kind, file, file.name)));

  const upload = (kind: PhotoKind, files: File[]) =>
    saving(async () => {
      if (kind === 'label') {
        const count = getLabelPhotos(item).length;
        const taken = files.slice(0, Math.max(0, MOST_LABEL_PHOTOS - count));
        const leftOut = files.length - taken.length;

        if (!taken.length) {
          setStep('');
          showToast(`Up to ${MOST_LABEL_PHOTOS} photos. Delete one first`, { bad: true });
          return;
        }

        await readLabel(await sendAll(kind, taken));

        if (leftOut) {
          showToast(`Up to ${MOST_LABEL_PHOTOS} photos. ${leftOut} not added`);
        }
      } else {
        await keepPhoto(kind, await uploadMedia(kind, files[0], files[0].name));
      }
    });

  const addMore = (kind: PhotoKind, files: File[]) =>
    saving(async () => {
      const before = item.photos.more ?? [];
      const taken = files.slice(0, Math.max(0, MOST_BESIDE - before.length));
      const leftOut = files.length - taken.length;

      if (!taken.length) {
        setStep('');
        showToast(`Up to ${MOST_BESIDE} photos. Delete one first`, { bad: true });
        return;
      }

      const added = await sendAll(kind, taken);
      const more = [...before, ...added];
      const isSaved = await submitChange('PATCH', address, { photos: { more } }, 'Photo added');
      setStep('');

      if (isSaved && leftOut) {
        showToast(`Up to ${MOST_BESIDE} photos. ${leftOut} not added`);
      }
    });

  const deleteLabel = (media: string) =>
    submitChange('DELETE', `${address}/label/${media}`, undefined, 'Photo deleted');

  return { step, upload, addMore, deleteLabel };
}
