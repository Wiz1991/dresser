import { type ReactNode, useState } from 'react';
import type { Draft, Item } from '../../../../../domain/types.ts';
import { Button } from '../../../components/ui/button.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { Spinner } from '../../../components/ui/Spinner.tsx';
import { cn } from '../../../lib/cn.ts';
import { getMediaUrl } from '../../../lib/garment.ts';
import { useApp } from '../../../lib/store.tsx';
import { DraftPicture, findPictureId, isFloatingPicture } from '../DraftPicture.tsx';
import { SOURCE_ICONS } from '../drafts/draft-words.ts';

interface NamedPicture {
  id: string;
  name: string;
  isOwn: boolean;
}

function listPictures(item: Partial<Item>): NamedPicture[] {
  const { photos = {} } = item;

  const all: [string | undefined, string][] = [
    [photos.shop, 'Shop'],
    [photos.flat, 'AI picture'],
    [photos.front ?? photos.back, 'Photo'],
    [photos.texture, 'Fabric'],
    [photos.label, 'Label'],
    ...(photos.labelMore ?? []).map((id, index): [string, string] => [id, `Label ${index + 2}`]),
    [photos.back, 'Back'],
  ];

  const pictures = new Map<string, NamedPicture>();

  for (const [id, name] of all) {
    if (id && !pictures.has(id)) {
      pictures.set(id, { id, name, isOwn: id !== photos.shop && id !== photos.flat });
    }
  }

  const mainId = findPictureId(item);

  return [...pictures.values()].sort(
    (one, other) => Number(other.id === mainId) - Number(one.id === mainId),
  );
}

const isLabelPhoto = ({ photos }: Partial<Item>, id: string) =>
  photos?.label === id || !!photos?.labelMore?.includes(id);

interface DraftPicturesProps {
  draft: Draft;
  item: Partial<Item>;
  children: ReactNode;
}

export function DraftPictures({ draft, item, children }: DraftPicturesProps) {
  const [enlarged, setEnlarged] = useState<NamedPicture | null>(null);
  const { submitChange } = useApp();
  const [isOwnOpen, setIsOwnOpen] = useState(false);
  const [main, ...rest] = listPictures(item);
  const hasProduct = !!(item.photos?.shop || item.photos?.flat);
  const others = rest.filter(({ isOwn }) => !hasProduct || !isOwn);
  const ownPhotos = rest.filter(({ isOwn }) => hasProduct && isOwn);
  const canDelete = (id: string) => draft.state !== 'working' && isLabelPhoto(item, id);

  const deleteLabel = (id: string) => {
    setEnlarged(null);
    submitChange('DELETE', `/api/drafts/${draft.id}/label/${id}`, undefined, 'Photo deleted');
  };

  return (
    <div className="flex gap-4">
      {main ? (
        <MainPicture item={item} picture={main} onClick={() => setEnlarged(main)} />
      ) : (
        <div className="h-36 w-30 shrink-0 overflow-hidden bg-tile">
          <DraftPicture item={{ ...item, photos: {} }} icon={SOURCE_ICONS[draft.from]} />
        </div>
      )}
      <div className="grid min-w-0 flex-1 content-start gap-2">
        {children}
        {others.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {others.map(picture => (
              <SmallPicture
                key={picture.id}
                item={item}
                picture={picture}
                onClick={() => setEnlarged(picture)}
              />
            ))}
          </div>
        )}
        {item.photos?.worn === 'busy' && <Spinner label="Making the product picture" />}
        <PictureSwitch draft={draft} item={item} />
        {ownPhotos.length > 0 && (
          <Button
            variant="link"
            size="sm"
            className="justify-self-start px-0 text-muted-foreground"
            onClick={() => setIsOwnOpen(true)}
          >
            Your photos ({ownPhotos.length})
          </Button>
        )}
      </div>
      {enlarged && (
        <Sheet isWide title={enlarged.name} close={() => setEnlarged(null)}>
          <LargePicture
            picture={enlarged}
            onDelete={canDelete(enlarged.id) ? () => deleteLabel(enlarged.id) : undefined}
          />
        </Sheet>
      )}
      {isOwnOpen && ownPhotos.length > 0 && (
        <Sheet isWide title="Your photos" close={() => setIsOwnOpen(false)}>
          {ownPhotos.map(photo => (
            <figure key={photo.id} className="grid gap-2">
              <figcaption className="text-sm">{photo.name}</figcaption>
              <LargePicture
                picture={photo}
                onDelete={canDelete(photo.id) ? () => deleteLabel(photo.id) : undefined}
              />
            </figure>
          ))}
        </Sheet>
      )}
    </div>
  );
}

interface LargePictureProps {
  picture: NamedPicture;
  onDelete?: () => void;
}

const LargePicture = ({ picture, onDelete }: LargePictureProps) => (
  <>
    <img
      className="max-h-[75dvh] w-full bg-tile object-contain"
      src={getMediaUrl(picture.id, 1600)}
      alt={picture.name}
    />
    {onDelete && (
      <Button variant="outline" onClick={onDelete}>
        <Icon name="trash" size={18} />
        Delete
      </Button>
    )}
  </>
);

interface PictureButtonProps {
  item: Partial<Item>;
  picture: NamedPicture;
  onClick: () => void;
}

const MainPicture = ({ item, picture, onClick }: PictureButtonProps) => (
  <button
    type="button"
    className="relative h-36 w-30 shrink-0 overflow-hidden bg-tile"
    aria-label={`${picture.name}, larger`}
    onClick={onClick}
  >
    <img
      src={getMediaUrl(picture.id, 480)}
      alt=""
      className={cn(
        'size-full',
        isFloatingPicture(item, picture.id) ? 'object-contain p-[7%]' : 'object-cover',
      )}
    />
    <span className="absolute bottom-1.5 left-1.5 bg-background px-1.5 py-0.5 text-xs text-foreground">
      {picture.name}
    </span>
  </button>
);

const SmallPicture = ({ item, picture, onClick }: PictureButtonProps) => (
  <button
    type="button"
    className="h-14 w-11 overflow-hidden bg-tile"
    aria-label={`${picture.name}, larger`}
    title={picture.name}
    onClick={onClick}
  >
    <img
      src={getMediaUrl(picture.id, 160)}
      alt=""
      className={cn(
        'size-full',
        isFloatingPicture(item, picture.id) ? 'object-contain p-0.5' : 'object-cover',
      )}
    />
  </button>
);

function PictureSwitch({ draft, item }: Pick<DraftPicturesProps, 'draft' | 'item'>) {
  const { submitChange } = useApp();
  const { flat, shop, shown } = item.photos ?? {};
  if (!flat || !shop) {
    return null;
  }

  const isShopShown = shown === 'shop';

  const change = () =>
    submitChange('PATCH', `/api/drafts/${draft.id}`, {
      item: { photos: { shown: isShopShown ? 'flat' : 'shop' } },
    });

  return (
    <Button variant="link" size="sm" className="justify-self-start px-0" onClick={change}>
      {isShopShown ? 'Use AI picture' : 'Use shop photo'}
    </Button>
  );
}
