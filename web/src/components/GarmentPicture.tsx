import { clsx } from 'clsx';
import type { Item } from '../../../domain/types.ts';
import { useDrawingBitmap } from '../lib/drawing-bitmaps.ts';
import {
  drawGarment,
  findShownPhoto,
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
  className?: string;
  isEager?: boolean;
}

export function GarmentPicture({
  item,
  width = 480,
  alt,
  isTile,
  isWhole,
  className,
  isEager,
}: GarmentPictureProps) {
  const photo = findShownPhoto(item);
  const drawing = photo ? '' : drawGarment(item);
  const bitmapUrl = useDrawingBitmap(drawing, chooseBitmapWidth(width));
  const isPhoto = !!photo && hasBackground(photo);
  const isFramed = isPhoto && !isWhole;
  const getUrl = isFramed ? getTileUrl : getMediaUrl;
  const showLoaded = useSoftArrival();

  return (
    <img
      onLoad={showLoaded}
      className={clsx(isTile && IN_TILE, className, isPhoto && 'photo', isFramed && PHOTO)}
      src={photo ? getUrl(photo.id, width) : (bitmapUrl ?? drawing)}
      alt={alt ?? item.name}
      loading={isEager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  );
}
