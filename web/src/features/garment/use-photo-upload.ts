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
  const replacedCutOut = useRef<{ id?: string } | null>(null);
  const cutOut = item.photos.cut;
  const address = `/api/items/${item.id}`;

  useEffect(() => {
    if (step !== READING_COLOUR) {
      return;
    }

    if (replacedCutOut.current && cutOut && cutOut !== replacedCutOut.current.id) {
      setStep('');
      return;
    }

    const timer = setTimeout(() => setStep(''), LONGEST_WAIT);
    return () => clearTimeout(timer);
  }, [step, cutOut]);

  const readLabel = async ([media, ...more]: string[]) => {
    setStep('Reading label');
    await submitChange('POST', `${address}/label`, { media, more }, 'Label read');
    setStep('');
  };

  const keepPhoto = async (kind: PhotoKind, media: string) => {
    const isSaved = await submitChange(
      'PATCH',
      address,
      { photos: { [kind]: media } },
      'Photo added',
    );

    if (!isSaved || kind !== 'front') {
      setStep('');
      return;
    }

    replacedCutOut.current = { id: cutOut };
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
          showToast(`${MOST_LABEL_PHOTOS} at most, delete one first`, { bad: true });
          return;
        }

        await readLabel(await sendAll(kind, taken));

        if (leftOut) {
          showToast(`${MOST_LABEL_PHOTOS} at most, ${leftOut} left out`);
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
        showToast(`${MOST_BESIDE} at most, delete one first`, { bad: true });
        return;
      }

      const added = await sendAll(kind, taken);
      const more = [...before, ...added];
      const isSaved = await submitChange('PATCH', address, { photos: { more } }, 'Photo added');
      setStep('');

      if (isSaved && leftOut) {
        showToast(`${MOST_BESIDE} at most, ${leftOut} left out`);
      }
    });

  const deleteLabel = (media: string) =>
    submitChange('DELETE', `${address}/label/${media}`, undefined, 'Photo deleted');

  return { step, upload, addMore, deleteLabel };
}
