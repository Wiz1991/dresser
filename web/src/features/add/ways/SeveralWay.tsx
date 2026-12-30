import { useEffect, useState } from 'react';
import type { FoundPiece } from '../../../../../domain/photos/found-piece.ts';
import { FileButton } from '../../../components/FileButton.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { Checkbox } from '../../../components/ui/checkbox.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
import { Spinner } from '../../../components/ui/Spinner.tsx';
import { api } from '../../../lib/api.ts';
import { cn } from '../../../lib/cn.ts';
import { BadPicture, cropPicture, makeSmallCopy } from '../../../lib/photo/files.ts';
import { navigate } from '../../../lib/route.ts';
import { formatCount } from '../../../lib/words.ts';
import { describeUnreadable } from '../photo-queue/describe-problem.ts';
import { addMany } from '../photo-queue/take-photos.ts';
import type { Say } from '../photos/use-arrivals.tsx';

interface CutPiece extends FoundPiece {
  file: File;
  url: string;
}

interface Photo {
  url: string;
  pieces?: CutPiece[];
}

async function findPieces(file: File): Promise<CutPiece[]> {
  const form = new FormData();
  form.append('file', await makeSmallCopy(file), 'clothes.jpg');
  const { data } = await api<{ data: FoundPiece[] }>('POST', '/api/capture/pieces', form);
  const pieces: CutPiece[] = [];

  for (const piece of data) {
    const cut = await cropPicture(file, piece.box);

    pieces.push({
      ...piece,
      file: new File([cut], `${piece.name}.jpg`, { type: cut.type }),
      url: URL.createObjectURL(cut),
    });
  }

  return pieces;
}

const letGo = (photo: Photo | null) =>
  [photo?.url, ...(photo?.pieces ?? []).map(({ url }) => url)].forEach(
    url => url && URL.revokeObjectURL(url),
  );

function usePieces(say: Say) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [leftOut, setLeftOut] = useState<CutPiece[]>([]);
  useEffect(() => () => letGo(photo), [photo?.url]);
  const pieces = photo?.pieces ?? [];
  const chosen = pieces.filter(piece => !leftOut.includes(piece));

  return {
    photo,
    chosen,
    toggle: (piece: CutPiece) =>
      setLeftOut(
        leftOut.includes(piece) ? leftOut.filter(other => other !== piece) : [...leftOut, piece],
      ),
    look: async ([file]: File[]) => {
      if (!file) {
        return;
      }

      const url = URL.createObjectURL(file);
      setPhoto({ url });
      setLeftOut([]);

      try {
        const found = await findPieces(file);
        setPhoto({ url, pieces: found });
      } catch (error) {
        say(error instanceof BadPicture ? describeUnreadable(error) : (error as Error).message, {
          bad: true,
        });

        setPhoto(null);
      }
    },
    add: () => {
      addMany(chosen.map(({ file }) => file));
      navigate('add');
    },
  };
}

const toShare = (part: number) => `${part * 100}%`;

function PhotoWithBoxes({ photo, chosen }: { photo: Photo; chosen: CutPiece[] }) {
  return (
    <div className="-mx-4 flex justify-center bg-tile lg:mx-0">
      <div className="relative">
        <img src={photo.url} alt="" className="block max-h-[52dvh] max-w-full" />
        {photo.pieces?.map((piece, index) => {
          const { x, y, width, height } = piece.box;

          return (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                'absolute rounded-md border-2 border-white outline-2 outline-black transition-opacity',
                !chosen.includes(piece) && 'opacity-30',
              )}
              style={{
                left: toShare(x),
                top: toShare(y),
                width: toShare(width),
                height: toShare(height),
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function SeveralWay({ say }: { say: Say }) {
  const { photo, chosen, toggle, look, add } = usePieces(say);

  if (!photo) {
    return (
      <div className="grid max-w-xl gap-4">
        <p className="text-[15px]">Lay the clothes side by side, a little apart.</p>
        <div className="flex flex-wrap gap-2">
          <FileButton isCamera onFiles={look}>
            <Icon name="camera" size={18} />
            Take photo
          </FileButton>
          <FileButton variant="outline" onFiles={look}>
            Library
          </FileButton>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <PhotoWithBoxes photo={photo} chosen={chosen} />
      {photo.pieces ? (
        <>
          <h2 className="text-base font-medium" role="status">
            {formatCount(photo.pieces.length, 'item')} found
          </h2>
          <ul className="divide-y">
            {photo.pieces.map((piece, index) => (
              <li key={index}>
                <label className="flex min-h-18 items-center gap-3 text-[15px]">
                  <img
                    src={piece.url}
                    alt=""
                    className="size-14 shrink-0 rounded-md bg-tile object-cover"
                  />
                  <span dir="auto" className="min-w-0 flex-1 truncate">
                    {piece.name}
                  </span>
                  <Checkbox
                    className="size-6"
                    checked={chosen.includes(piece)}
                    onCheckedChange={() => toggle(piece)}
                  />
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <FileButton variant="outline" onFiles={look}>
              Change photo
            </FileButton>
            <Button className="flex-1" disabled={!chosen.length} onClick={add}>
              <Icon name="plus" />
              Add {chosen.length}
            </Button>
          </div>
        </>
      ) : (
        <Spinner label="Looking for clothes" />
      )}
    </div>
  );
}
