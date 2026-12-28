import type { Item } from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { cn } from '../../lib/cn.ts';

interface MiniPictureProps {
  item: Item;
  width: number;
  isFaded: boolean;
}

export const MiniPicture = ({ item, width, isFaded }: MiniPictureProps) => (
  <GarmentPicture
    item={item}
    width={width}
    alt=""
    className={cn('size-full object-contain', isFaded && 'opacity-40')}
  />
);
