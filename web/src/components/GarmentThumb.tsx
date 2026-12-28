import type { Item } from '../../../domain/types.ts';
import { cn } from '../lib/cn.ts';
import { GarmentPicture } from './GarmentPicture.tsx';

interface GarmentThumbProps {
  item: Item;
  className: string;
  width?: number;
  isFaded?: boolean;
  title?: string;
}

export const GarmentThumb = ({
  item,
  className,
  width = 160,
  isFaded,
  title,
}: GarmentThumbProps) => (
  <span
    className={cn('block shrink-0 bg-tile', className, 'has-[.photo]:p-0', isFaded && 'opacity-40')}
    title={title}
  >
    <GarmentPicture item={item} width={width} alt="" className="size-full object-contain" />
  </span>
);
