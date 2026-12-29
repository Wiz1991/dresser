import type { Item } from '../../../../domain/types.ts';
import { cn } from '../../lib/cn.ts';
import { findShownPhoto } from '../../lib/garment.ts';
import { GarmentPicture } from '../GarmentPicture.tsx';
import { type OutfitShape, type PlacedItem, placeOutfit } from './place-outfit.ts';

const SHAPES: Record<OutfitShape, string> = {
  wide: 'aspect-[1.05] w-[min(100cqw,105cqh)]',
  tall: 'aspect-[0.76] w-[min(100cqw,76cqh)]',
};

interface PieceProps {
  placed: PlacedItem;
  width: number;
  isFaded?: boolean;
  isChosen?: boolean;
  onPick?: (item: Item) => void;
}

function Piece({ placed, width, isFaded, isChosen, onPick }: PieceProps) {
  const { item, place, layer, isStanding } = placed;
  const isDrawn = !findShownPhoto(item);
  const [left, top, wide, high] = place.map(share => `${share}%`);

  const picture = (
    <GarmentPicture
      item={item}
      width={width}
      alt=""
      isAlone
      isEager
      className={cn(
        'pointer-events-none size-full object-contain transition-opacity duration-300',
        isStanding ? 'object-bottom' : 'object-top',
        isDrawn && (isStanding ? 'origin-bottom scale-150' : 'origin-top scale-118'),
        isFaded && 'opacity-35',
      )}
    />
  );

  const box = {
    style: { left, top, width: wide, height: high, zIndex: Math.round(layer * 10) },
    className: cn('absolute block', isChosen && 'rounded-md outline-2 outline-foreground'),
  };

  if (!onPick) {
    return <span {...box}>{picture}</span>;
  }

  return (
    <button type="button" tabIndex={-1} onClick={() => onPick(item)} {...box}>
      {picture}
    </button>
  );
}

interface OutfitPictureProps {
  items: Item[];
  shape?: OutfitShape;
  className?: string;
  pictureWidth?: number;
  isFaded?: (item: Item) => boolean;
  isChosen?: (item: Item) => boolean;
  onPick?: (item: Item) => void;
}

export const OutfitPicture = ({
  items,
  shape = 'tall',
  className,
  pictureWidth = 320,
  isFaded,
  isChosen,
  onPick,
}: OutfitPictureProps) => (
  <span
    aria-hidden="true"
    className={cn('grid place-items-center [container-type:size]', className)}
  >
    <span className={cn('relative isolate block', SHAPES[shape])}>
      {placeOutfit(items, shape).map(placed => (
        <Piece
          key={placed.item.id}
          placed={placed}
          width={pictureWidth}
          isFaded={isFaded?.(placed.item)}
          isChosen={isChosen?.(placed.item)}
          onPick={onPick}
        />
      ))}
    </span>
  </span>
);

interface OutfitThumbProps extends Pick<OutfitPictureProps, 'items' | 'isFaded' | 'className'> {
  label?: string;
}

export const OutfitThumb = ({ items, isFaded, className, label }: OutfitThumbProps) => (
  <span
    role={label ? 'img' : undefined}
    aria-label={label}
    className={cn('block shrink-0 rounded-md bg-tile p-1.5', className)}
  >
    <OutfitPicture items={items} isFaded={isFaded} pictureWidth={160} className="size-full" />
  </span>
);

export const LargeOutfit = ({ items, isFaded }: Pick<OutfitPictureProps, 'items' | 'isFaded'>) =>
  items.length > 0 && (
    <span className="stage block rounded-lg p-3">
      <OutfitPicture
        items={items}
        isFaded={isFaded}
        shape="wide"
        pictureWidth={480}
        className="h-72 w-full"
      />
    </span>
  );
