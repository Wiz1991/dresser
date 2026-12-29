import { clsx } from 'clsx';
import type { Item } from '../../../domain/types.ts';
import { useDrawingBitmap } from '../lib/drawing-bitmaps.ts';
import {
  drawGarment,
  findShownPhoto,
  getAloneUrl,
  getMediaUrl,
  getTileUrl,
  hasBackground,
} from '../lib/garment.ts';
import { useSoftArrival } from '../lib/motion/use-soft-arrival.ts';

function chooseBitmapWidth(width: number) {
  if (width <= 200) {
    return 240;
  }

  return width <= 480 ? 560 : 1100;
}

const IN_TILE = 'absolute inset-0 size-full object-contain p-[7%]';
const PHOTO = '[&.photo]:object-cover [&.photo]:p-0 [&.photo]:mix-blend-multiply';

interface GarmentPictureProps {
  item: Item;
  width?: number;
  alt?: string;
  isTile?: boolean;
  isWhole?: boolean;
  isAlone?: boolean;
  className?: string;
  isEager?: boolean;
}

export function GarmentPicture({
  item,
  width = 480,
  alt,
  isTile,
  isWhole,
  isAlone,
  className,
  isEager,
}: GarmentPictureProps) {
  const photo = findShownPhoto(item);
  const drawing = photo ? '' : drawGarment(item);
  const bitmapUrl = useDrawingBitmap(drawing, chooseBitmapWidth(width));
  const isPhoto = !!photo && hasBackground(photo);
  const isShown = isPhoto && !isAlone;
  const isFramed = isShown && !isWhole;
  const showLoaded = useSoftArrival();

  const choosePhotoUrl = (id: string) => {
    if (isAlone) {
      return getAloneUrl(id, width);
    }

    return isFramed ? getTileUrl(id, width) : getMediaUrl(id, width);
  };

  return (
    <img
      onLoad={showLoaded}
      className={clsx(isTile && IN_TILE, className, isShown && 'photo', isFramed && PHOTO)}
      src={photo ? choosePhotoUrl(photo.id) : (bitmapUrl ?? drawing)}
      alt={alt ?? item.name}
      loading={isEager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  );
}
