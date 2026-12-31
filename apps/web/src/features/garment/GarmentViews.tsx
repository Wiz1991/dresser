import Lightbox from 'yet-another-react-lightbox';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import type { Item } from '@komoda/domain/types.ts';
import { type ReactNode, useState } from 'react';
import { DeletePhotoButton } from '../../components/DeletePhotoButton.tsx';
import { FileButton } from '../../components/FileButton.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { cn } from '../../lib/cn.ts';
import { drawGarment, getMediaUrl } from '../../lib/garment.ts';
import { getPictureName } from '../../lib/motion/shared-picture.ts';
import { type GarmentView, getViewUrl } from './garment-views.ts';
import type { GarmentPictures } from './use-garment-views.ts';
import { getLabelPhotos, type PhotoKind, usePhotoUpload } from './use-photo-upload.ts';

interface PictureZoomProps {
  views: GarmentView[];
  isOpen: boolean;
  index: number;
  garmentName: string;
  onStep: (index: number) => void;
  children?: ReactNode;
  onClose: () => void;
}

const HIDDEN = () => null;
const SHADE = { backgroundColor: 'rgb(0 0 0 / 0.6)', borderRadius: 999, filter: 'none', margin: 8 };

export function PictureZoom(props: PictureZoomProps) {
  const { views, isOpen, index, garmentName, onStep, children, onClose } = props;
  const hasMore = views.length > 1;
  const view = views[index];

  return (
    <Lightbox
      open={isOpen}
      close={onClose}
      index={index}
      slides={views.map(view => ({
        src: getViewUrl(view, 1920),
        alt: `${garmentName}, ${view.name.toLowerCase()}`,
      }))}
      on={{
        view: shown => onStep(shown.index),
        exiting: () => onStep(index),
      }}
      plugins={[Zoom]}
      zoom={{ scrollToZoom: true, maxZoomPixelRatio: 3 }}
      carousel={{ finite: !hasMore, padding: 0, imageProps: { className: 'bg-tile' } }}
      controller={{ closeOnPullDown: true }}
      styles={{ button: SHADE }}
      labels={{ Previous: 'Previous picture', Next: 'Next picture', Lightbox: garmentName }}
      render={{
        iconClose: () => <Icon name="close" />,
        iconPrev: () => <Icon name="back" />,
        iconNext: () => <Icon name="next" />,
        buttonZoom: HIDDEN,
        ...(!hasMore && { buttonPrev: HIDDEN, buttonNext: HIDDEN }),
        controls: () =>
          view && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 grid justify-items-center gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] text-sm text-white">
              {children}
              <p aria-live="polite" className="rounded-full bg-black/60 px-3 py-1.5">
                {view.name}
                {view.kind === 'flat' && ', AI picture'}
                {hasMore && ` ${index + 1} of ${views.length}`}
              </p>
            </div>
          ),
      }}
    />
  );
}

const PHOTOS: { kind: PhotoKind; name: string; tip: string }[] = [
  { kind: 'front', name: 'Front', tip: 'The whole item, best flat or on a hanger' },
  { kind: 'back', name: 'Back', tip: 'Turned over' },
  { kind: 'texture', name: 'Close-up', tip: 'Fabric, sharp' },
  { kind: 'label', name: 'Label', tip: 'The whole label, flat and sharp' },
];

interface AddPhotosSheetProps {
  item: Item;
  onPick: (kind: PhotoKind, files: File[]) => void;
  onPickMore: (kind: PhotoKind, files: File[]) => void;
  onDeleteLabel: (media: string) => void;
  close: () => void;
}

function AddPhotosSheet({ item, onPick, onPickMore, onDeleteLabel, close }: AddPhotosSheetProps) {
  const closeAnd = (add: AddPhotosSheetProps['onPick'], kind: PhotoKind) => (files: File[]) => {
    close();
    add(kind, files);
  };

  return (
    <Sheet title="Photos" close={close}>
      <ul className="divide-y">
        {PHOTOS.map(({ kind, name, tip }) => {
          const photo = item.photos[kind];
          const isLabel = kind === 'label';
          const verb = photo && !isLabel ? 'Replace' : 'Add';

          return (
            <li
              key={kind}
              className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 py-3"
            >
              <span className="grid h-16 w-14 place-items-center overflow-hidden bg-tile text-muted-foreground">
                {photo ? (
                  <img className="size-full object-cover" src={getMediaUrl(photo, 160)} alt="" />
                ) : (
                  <Icon name="camera" />
                )}
              </span>
              <div className="text-sm">
                {name}
                <p className="text-[13px] text-muted-foreground">{tip}</p>
              </div>
              <span className="flex gap-2">
                <FileButton
                  variant="outline"
                  size="sm"
                  isMultiple={isLabel}
                  label={`${verb} ${name}`}
                  onFiles={closeAnd(onPick, kind)}
                >
                  {verb}
                </FileButton>
                {photo && !isLabel && (
                  <FileButton
                    variant="outline"
                    size="sm"
                    isMultiple
                    title="Add another"
                    label={`Add another ${name}`}
                    onFiles={closeAnd(onPickMore, kind)}
                  >
                    <Icon name="plus" size={16} />
                  </FileButton>
                )}
              </span>
              {isLabel && photo && (
                <div className="col-span-full flex flex-wrap gap-2">
                  {getLabelPhotos(item).map((id, index) => (
                    <span key={id} className="relative h-17 w-14 overflow-hidden bg-tile">
                      <img className="size-full object-cover" src={getMediaUrl(id, 160)} alt="" />
                      <DeletePhotoButton
                        label={`Delete label photo ${index + 1}`}
                        onClick={() => onDeleteLabel(id)}
                      />
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

const FRAME =
  'relative aspect-[4/5] max-h-[56dvh] w-full overflow-hidden bg-tile xl:max-h-none max-md:-mx-4 max-md:w-auto max-md:aspect-auto max-md:h-[42dvh] max-md:min-h-52 max-md:group-has-[[data-line]]/pics:h-[36dvh]';

export interface GarmentViewsProps {
  item: Item;
  pictures: GarmentPictures;
}

export function GarmentViews({ item, pictures }: GarmentViewsProps) {
  const { views, index, goTo, setPicked, isAdding, setIsAdding } = pictures;
  const { step, upload, addMore, deleteLabel } = usePhotoUpload(item);
  const [isZoomed, setIsZoomed] = useState(false);

  const openZoom = (target: number) => {
    setPicked(target);
    setIsZoomed(true);
  };

  return (
    <>
      {views.length > 0 ? (
        <PictureTrack item={item} pictures={pictures} onOpen={openZoom} />
      ) : (
        <div {...getPictureName(item.id)} className={FRAME}>
          <img
            src={drawGarment(item)}
            className="garment size-full object-contain p-[9%] max-md:p-4"
            alt={item.name}
          />
        </div>
      )}
      {(step || item.photos.worn === 'busy') && (
        <Spinner label={step || 'Making the product picture'} />
      )}
      <PictureZoom
        views={views}
        isOpen={isZoomed}
        index={index}
        garmentName={item.name}
        onStep={target => goTo(target, false)}
        onClose={() => setIsZoomed(false)}
      />
      {isAdding && (
        <AddPhotosSheet
          item={item}
          onPick={upload}
          onPickMore={addMore}
          onDeleteLabel={deleteLabel}
          close={() => setIsAdding(false)}
        />
      )}
    </>
  );
}

interface PictureTrackProps {
  item: Item;
  pictures: GarmentPictures;
  onOpen: (index: number) => void;
}

const PictureTrack = ({ item, pictures, onOpen }: PictureTrackProps) => (
  <div {...getPictureName(item.id)} className={FRAME}>
    <div
      className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
      ref={pictures.track}
      onScroll={pictures.handleScroll}
    >
      {pictures.views.map((view, index) => (
        <button
          type="button"
          key={view.kind}
          className="relative h-full w-full shrink-0 cursor-zoom-in snap-start snap-always focus-visible:-outline-offset-4"
          tabIndex={index === pictures.index ? 0 : -1}
          aria-label={`${view.name}, full screen`}
          onClick={() => onOpen(index)}
        >
          <LargePicture view={view} garmentName={item.name} isEager={index === 0} />
        </button>
      ))}
    </div>
    {pictures.views.length > 1 && (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3 bottom-3 bg-background px-1.5 py-0.5 text-xs text-foreground tabular-nums md:hidden"
      >
        {pictures.index + 1}/{pictures.views.length}
      </span>
    )}
  </div>
);

interface LargePictureProps {
  view: GarmentView;
  garmentName: string;
  isEager: boolean;
}

const LargePicture = ({ view, garmentName, isEager }: LargePictureProps) => (
  <>
    <img
      src={getViewUrl(view, 960)}
      className={cn(
        'size-full',
        view.isOwn
          ? 'object-cover max-md:object-contain'
          : 'garment object-contain p-[7%] max-md:p-4',
      )}
      alt={`${garmentName}, ${view.name.toLowerCase()}`}
      loading={isEager ? 'eager' : 'lazy'}
      draggable={false}
    />
    {view.kind === 'flat' && (
      <span className="absolute bottom-3 left-3 bg-background px-1.5 py-0.5 text-xs text-foreground">
        AI picture
      </span>
    )}
  </>
);
