import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { navigate } from '../../../lib/route.ts';
import type { Drafts } from '../drafts/use-drafts.ts';
import { findOpenGarment } from '../photo-queue/garment-list.ts';
import { MOST_AT_ONCE, MOST_OF_A_KIND, SHOTS, type ShotKind } from '../photo-queue/queue-types.ts';
import { addMany, addMore, addShot } from '../photo-queue/take-photos.ts';

interface ArrivalSheetProps {
  files: File[];
  onSameGarment: () => void;
  onOneEach: () => void;
  close: () => void;
}

const ArrivalSheet = ({ files, onSameGarment, onOneEach, close }: ArrivalSheetProps) => (
  <Sheet title={`${files.length} photos`} close={close}>
    <FilePreviews files={files} />
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={onSameGarment}>
        Same item
      </Button>
      <Button onClick={onOneEach}>Separate items</Button>
    </div>
  </Sheet>
);

function FilePreviews({ files }: { files: File[] }) {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    const created = files.map(file => URL.createObjectURL(file));
    setUrls(created);
    return () => created.forEach(url => URL.revokeObjectURL(url));
  }, [files]);

  return (
    <div className="grid grid-cols-4 gap-2">
      {urls.map(url => (
        <img key={url} src={url} alt="" className="aspect-[4/5] w-full bg-tile object-cover" />
      ))}
    </div>
  );
}

export type Say = Drafts['say'];
export type TakeFiles = (files: File[], kind?: ShotKind) => void;

const isPicture = (file: File) =>
  file.type.startsWith('image/') || /\.(jpe?g|png|webp|hei[cf])$/i.test(file.name);

const LIKELY_ORDER: ShotKind[] = ['front', 'label', 'texture', 'back'];

const listMissingShots = () => {
  const garment = findOpenGarment();
  return LIKELY_ORDER.filter(kind => !garment?.shots[kind]);
};

function addToOneGarment(files: File[]) {
  const kinds = listMissingShots();
  let garmentId = findOpenGarment()?.id;

  files.slice(0, kinds.length).forEach((file, index) => {
    garmentId = addShot(kinds[index], file, garmentId);
  });

  return Math.max(0, files.length - kinds.length);
}

export function useArrivals(say: Say) {
  const [asked, setAsked] = useState<File[] | null>(null);

  const addOneEach = (files: File[]) => {
    const leftOut = addMany(files);
    if (leftOut) {
      say(`Up to ${MOST_AT_ONCE} at once. ${leftOut} not added`);
    }

    navigate('add');
  };

  const take: TakeFiles = (files, kind) => {
    const pictures = files.filter(isPicture);

    if (!pictures.length) {
      if (files.length) {
        say('Choose photos only', { bad: true });
      }
    } else if (kind && kind !== 'front') {
      const leftOut = addMore(kind, pictures);
      if (leftOut) {
        say(`Up to ${MOST_OF_A_KIND} photos. ${leftOut} not added`);
      }
    } else if (pictures.length === 1) {
      addShot(kind ?? listMissingShots()[0] ?? 'front', pictures[0]);
    } else if (pictures.length > SHOTS.length) {
      addOneEach(pictures);
    } else {
      setAsked(pictures);
    }
  };

  const sheet = asked && (
    <ArrivalSheet
      files={asked}
      close={() => setAsked(null)}
      onSameGarment={() => {
        const leftOut = addToOneGarment(asked);
        if (leftOut) {
          say(`This item has all four photos. ${leftOut} not added`, { bad: true });
        }

        setAsked(null);

        if (!location.hash.startsWith('#add-photos')) {
          navigate('add-photos');
        }
      }}
      onOneEach={() => {
        addOneEach(asked);
        setAsked(null);
      }}
    />
  );

  return { take, sheet };
}
