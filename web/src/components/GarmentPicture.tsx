import { clsx } from 'clsx';
import { useState } from 'react';
import type { Item } from '../../../domain/types.ts';
import { useDrawingBitmap } from '../lib/drawing-bitmaps.ts';
import { drawGarment, findShownPhoto, getAloneUrl } from '../lib/garment.ts';
import { useSoftArrival } from '../lib/motion/use-soft-arrival.ts';

function chooseBitmapWidth(width: number) {
  if (width <= 200) {
    return 240;
  }

  return width <= 480 ? 560 : 1100;
}

const IN_TILE = 'absolute inset-0 size-full object-contain p-[7%]';

interface GarmentPictureProps {
  item: Item;
  width?: number;
  alt?: string;
  isTile?: boolean;
  className?: string;
  isEager?: boolean;
}

export function GarmentPicture({
  item,
  width = 480,
  alt,
  isTile,
  className,
  isEager,
}: GarmentPictureProps) {
  const [missingId, setMissingId] = useState('');
  const shown = findShownPhoto(item);
  const photo = shown?.id === missingId ? undefined : shown;
  const drawing = photo ? '' : drawGarment(item);
  const bitmapUrl = useDrawingBitmap(drawing, chooseBitmapWidth(width));
  const showLoaded = useSoftArrival();

  return (
    <img
      onLoad={showLoaded}
      onError={() => photo && setMissingId(photo.id)}
      className={clsx(photo ? 'garment' : 'drawn-garment', isTile && IN_TILE, className)}
      src={photo ? getAloneUrl(photo.id, width) : (bitmapUrl ?? drawing)}
      alt={alt ?? item.name}
      loading={isEager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  );
}
