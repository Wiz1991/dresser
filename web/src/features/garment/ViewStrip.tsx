import { useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';
import { findShownPhoto, getMediaUrl } from '../../lib/garment.ts';
import { useApp } from '../../lib/store.tsx';
import { type GarmentViewsProps, PictureZoom } from './GarmentViews.tsx';
import type { GarmentView } from './garment-views.ts';

export function ViewStrip({ item, pictures }: GarmentViewsProps) {
  const { state } = useApp();
  const { views, index: openIndex, goTo, setIsAdding } = pictures;

  return (
    <>
      <div
        className="-m-0.5 flex gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]"
        role="group"
        aria-label="Pictures"
      >
        {views.length > 1 &&
          views.map((view, index) => (
            <SmallPicture
              key={view.kind}
              view={view}
              isOpen={index === openIndex}
              onPick={() => goTo(index)}
            />
          ))}
        {state.role === 'owner' && <AddPictureButton onClick={() => setIsAdding(true)} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 empty:hidden">
        <MainPictureLine item={item} pictures={pictures} />
        <OwnPhotos item={item} pictures={pictures} />
      </div>
    </>
  );
}

interface SmallPictureProps {
  view: GarmentView;
  isOpen: boolean;
  onPick: () => void;
}

const SmallPicture = ({ view, isOpen, onPick }: SmallPictureProps) => (
  <button
    type="button"
    aria-pressed={isOpen}
    aria-label={view.name}
    title={view.name}
    onClick={onPick}
    className="h-20 w-16 shrink-0 bg-tile aria-pressed:outline aria-pressed:outline-foreground"
  >
    <img
      src={getMediaUrl(view.id, 160)}
      className={cn('size-full', view.hasBackground ? 'object-cover' : 'object-contain p-[7%]')}
      alt=""
      loading="lazy"
      draggable={false}
    />
  </button>
);

const AddPictureButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    className="grid h-20 w-16 shrink-0 place-content-center justify-items-center gap-1 border text-[11px] text-muted-foreground hover:text-foreground"
    onClick={onClick}
  >
    <Icon name="camera" size={20} />
    Add
  </button>
);

function useMainPicture(item: Item) {
  const { submitChange } = useApp();

  return ({ shownAs }: GarmentView) =>
    submitChange(
      'PATCH',
      `/api/items/${item.id}`,
      { photos: { shown: shownAs } },
      'Main picture changed',
    );
}

function MainPictureLine({ item, pictures: { views, view } }: GarmentViewsProps) {
  const showAsMain = useMainPicture(item);

  if (!view?.shownAs || views.filter(({ shownAs }) => shownAs).length < 2) {
    return null;
  }
  if (view.shownAs === findShownPhoto(item)?.kind) {
    return <p className="text-[13px] text-muted-foreground">{view.name}, main picture</p>;
  }

  return (
    <Button
      variant="link"
      size="sm"
      className="justify-self-start px-0"
      onClick={() => showAsMain(view)}
    >
      Use as main picture
    </Button>
  );
}

function OwnPhotos({ item, pictures: { ownPhotos } }: GarmentViewsProps) {
  const { state } = useApp();
  const showAsMain = useMainPicture(item);
  const [isOpen, setIsOpen] = useState(false);
  const [picked, setPicked] = useState(0);
  const index = Math.min(picked, Math.max(0, ownPhotos.length - 1));
  const photo = ownPhotos[index];

  if (!photo) {
    return null;
  }

  const open = () => {
    setPicked(0);
    setIsOpen(true);
  };

  const showPhotoAsMain = () => {
    setIsOpen(false);
    showAsMain(photo);
  };

  return (
    <>
      <Button
        variant="link"
        size="sm"
        className="ml-auto px-0 text-muted-foreground"
        onClick={open}
      >
        Your photos ({ownPhotos.length})
      </Button>
      <PictureZoom
        views={ownPhotos}
        isOpen={isOpen}
        index={index}
        garmentName={item.name}
        onStep={setPicked}
        onClose={() => setIsOpen(false)}
      >
        {photo.shownAs && state.role === 'owner' && (
          <Button
            variant="outline"
            size="sm"
            className="pointer-events-auto text-foreground"
            onClick={showPhotoAsMain}
          >
            Use as main picture
          </Button>
        )}
      </PictureZoom>
    </>
  );
}
