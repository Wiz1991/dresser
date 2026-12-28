import type { ReactNode } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { GarmentThumbnails } from '../../components/GarmentThumbnails.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';

interface NextRowProps {
  words: ReactNode;
  items: Item[];
  children?: ReactNode;
}

export const NextRow = ({ words, items, children }: NextRowProps) => (
  <>
    <div className="mb-3 text-[15px] leading-[22px]">{words}</div>
    <div className="flex items-end justify-between gap-3">
      <GarmentThumbnails items={items} />
      {children}
    </div>
  </>
);

export const NEXT_NAME = 'flex items-center gap-1 text-base font-medium';

export const NextLinkName = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <span className={cn(NEXT_NAME, 'underline-offset-4', className, 'group-hover:underline')}>
    {children}
    <Icon name="next" size={16} />
  </span>
);
