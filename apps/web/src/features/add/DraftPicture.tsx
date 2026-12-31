import type { Item } from '@komoda/domain/types.ts';
import { Icon, type IconName } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';
import { drawGarment, findShownPhoto, getMediaUrl } from '../../lib/garment.ts';

export const PLAIN: Partial<Item> = {
  hex: '#8d9096',
  pattern: 'plain',
  texture: 'jersey',
  name: '',
  photos: {},
};

export const findPictureId = (item: Partial<Item>) =>
  findShownPhoto(item)?.id ?? item.photos?.texture ?? item.photos?.label;

export const isFloatingPicture = ({ photos }: Partial<Item>, pictureId: string) =>
  pictureId === photos?.flat;

interface DraftPictureProps {
  item: Partial<Item>;
  width?: number;
  icon: IconName;
  isSmall?: boolean;
}

export function DraftPicture({ item, width = 480, icon, isSmall }: DraftPictureProps) {
  const pictureId = findPictureId(item);

  if (!pictureId && !item.type) {
    return (
      <span className="grid size-full place-items-center text-muted-foreground">
        <Icon name={icon} size={isSmall ? 20 : 28} />
      </span>
    );
  }

  const isFloating = !pictureId || isFloatingPicture(item, pictureId);

  return (
    <img
      src={pictureId ? getMediaUrl(pictureId, width) : drawGarment({ ...PLAIN, ...item } as Item)}
      alt=""
      loading="lazy"
      draggable={false}
      className={cn('size-full', getFit(isFloating, isSmall))}
    />
  );
}

function getFit(isFloating: boolean, isSmall?: boolean) {
  if (!isFloating) {
    return 'object-cover';
  }

  return isSmall ? 'object-contain p-0.5' : 'object-contain p-[7%]';
}
