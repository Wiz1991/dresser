import type { Item } from '../../../../domain/types.ts';
import { cn } from '../../lib/cn.ts';
import { GarmentPicture } from '../GarmentPicture.tsx';

interface GarmentPileProps {
  items: Item[];
  max?: number;
  className?: string;
  width?: number;
  isBare?: boolean;
}

export function GarmentPile({ items, max = 3, className, width = 160, isBare }: GarmentPileProps) {
  const moreCount = items.length - max;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center gap-1',
        !isBare && 'stage rounded-md p-1.5',
        className,
      )}
    >
      {items.slice(0, max).map(item => (
        <span key={item.id} className="block h-full min-w-0 flex-1" title={item.name}>
          <GarmentPicture
            item={item}
            width={width}
            alt=""
            isAlone
            className="size-full object-contain"
          />
        </span>
      ))}
      {moreCount > 0 && <span className="shrink-0 text-[13px]">+{moreCount}</span>}
    </span>
  );
}
