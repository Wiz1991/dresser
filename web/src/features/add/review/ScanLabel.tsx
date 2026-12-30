import { useEffect, useState } from 'react';
import type { Draft, Item } from '../../../../../domain/types.ts';
import { FileButton } from '../../../components/FileButton.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
import { Spinner } from '../../../components/ui/Spinner.tsx';
import { StateIcon } from '../../../components/ui/StateIcon.tsx';
import { findAdvice } from '../../../lib/photo/check.ts';
import { checkFile, prepareUpload } from '../../../lib/photo/files.ts';
import { useApp } from '../../../lib/store.tsx';
import { uploadMedia } from '../../../lib/upload-media.ts';
import { hasAbility } from '../../../lib/words.ts';
import { isMaterialKnown } from '../drafts/known-facts.ts';
import { describeUnreadable } from '../photo-queue/describe-problem.ts';
import { MOST_OF_A_KIND } from '../photo-queue/queue-types.ts';
import { describeAdvice } from '../photos/shot-words.ts';

interface HeldPhotos {
  files: Blob[];
  url: string;
  reason: string;
}

const countLabelPhotos = ({ item: { photos } }: Draft) =>
  (photos?.label ? 1 : 0) + (photos?.labelMore?.length ?? 0);

const uploadLabel = async (file: Blob) => uploadMedia('label', await prepareUpload(file));

function useLabelPhoto(draft: Draft) {
  const { submitChange, showToast } = useApp();
  const [held, setHeld] = useState<HeldPhotos | null>(null);
  const [progress, setProgress] = useState('');

  useEffect(
    () => () => {
      if (held) {
        URL.revokeObjectURL(held.url);
      }
    },
    [held],
  );

  const hold = (files: Blob[], picture: Blob, reason: string) => {
    const count = files.length > 1 ? `${files.length} photos: ` : '';
    setHeld({ files, url: URL.createObjectURL(picture), reason: count + reason });
  };

  const upload = async (files: Blob[]) => {
    setProgress('Uploading');

    try {
      const [label, ...labelMore] = await Promise.all(files.map(uploadLabel));
      const photos = { label, ...(labelMore.length && { labelMore }) };
      return !!(await submitChange('PATCH', `/api/drafts/${draft.id}`, { item: { photos } }));
    } catch (error) {
      showToast((error as Error).message, { bad: true });
      return false;
    }
  };

  const send = async (files: Blob[]) => {
    if (await upload(files)) {
      setHeld(null);
    } else {
      hold(files, files[0], 'Not sent');
    }

    setProgress('');
  };

  const take = async (picked: File[]) => {
    const room = MOST_OF_A_KIND - countLabelPhotos(draft);
    const files = picked.slice(0, Math.max(0, room));
    if (files.length < picked.length) {
      showToast(`Up to ${MOST_OF_A_KIND} photos. ${picked.length - files.length} not added`);
    }

    setProgress('Checking');
    setHeld(null);
    const good: File[] = [];
    const bad: { file: File; thumb: Blob; reason: string }[] = [];

    for (const file of files) {
      try {
        const { check, thumb } = await checkFile(file, 'label');
        const advice = findAdvice(check);

        if (advice?.state === 'bad') {
          bad.push({ file, thumb, reason: describeAdvice(advice) });
        } else {
          good.push(file);
        }
      } catch (error) {
        showToast(describeUnreadable(error), { bad: true });
      }
    }

    const isSent = !good.length || (await upload(good));
    const left = [...(isSent ? [] : good), ...bad.map(({ file }) => file)];
    if (left.length) {
      hold(left, isSent ? bad[0].thumb : good[0], isSent ? bad[0].reason : 'Not sent');
    }

    setProgress('');
  };

  return { held, progress, send, take };
}

interface ScanLabelProps {
  draft: Draft;
  item: Partial<Item>;
}

export function ScanLabel({ draft, item }: ScanLabelProps) {
  const { state } = useApp();
  const label = useLabelPhoto(draft);
  const { held } = label;
  const progress = label.progress || draft.step;
  if (progress) {
    return <Spinner label={progress} />;
  }

  if (!hasAbility(state, 'read')) {
    return (
      <p className="text-[13px] text-muted-foreground">
        This server can’t read labels. Enter material and care yourself.
      </p>
    );
  }

  if (!held) {
    const isRead = isMaterialKnown(item);

    return (
      <div className="flex flex-wrap items-center gap-3">
        <FileButton isMultiple size="sm" variant="outline" onFiles={label.take}>
          <Icon name="camera" size={16} />
          {item.photos?.label ? 'Add label' : 'Scan label'}
        </FileButton>
        {item.photos?.label && !isRead && (
          <span className="text-[13px] text-warn">Couldn’t read the label</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <img src={held.url} alt="Label photo" className="h-20 w-16 bg-tile object-cover" />
      <div className="grid gap-2 text-sm">
        <p className="flex items-center gap-2" role="status">
          <StateIcon state="warn" />
          {held.reason}
        </p>
        <div className="flex flex-wrap gap-2">
          <FileButton isCamera size="sm" variant="outline" onFiles={label.take}>
            Retake
          </FileButton>
          <Button size="sm" variant="outline" onClick={() => label.send(held.files)}>
            Use anyway
          </Button>
        </div>
      </div>
    </div>
  );
}
