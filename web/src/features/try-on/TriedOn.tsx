import { type ReactNode, useMemo } from 'react';
import type { TryOn } from '../../../../domain/types.ts';
import { Icon } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';
import { getMediaUrl } from '../../lib/garment.ts';
import { useApp } from '../../lib/store.tsx';
import { formatFullDate } from '../../lib/words.ts';
import { findTriedItems, nameClothes } from './try-ons.ts';

interface TriedOnProps {
  tried: TryOn;
  isChosen?: boolean;
  className: string;
  children?: ReactNode;
}

export function TriedOn({ tried, isChosen, className, children }: TriedOnProps) {
  const { state } = useApp();

  const name = useMemo(() => {
    const items = findTriedItems(state, tried);
    return items.length ? nameClothes(items) : 'Outfit';
  }, [state.items, tried]);

  return (
    <>
      <span
        className={cn(
          'mb-1.5 grid place-items-center overflow-hidden bg-tile text-muted-foreground',
          className,
          isChosen && 'outline-2 outline-offset-2 outline-foreground',
        )}
      >
        {tried.state === 'ready' && tried.media ? (
          <img
            src={getMediaUrl(tried.media, 480)}
            alt=""
            loading="lazy"
            className="size-full object-cover object-top"
          />
        ) : (
          <Icon name={tried.state === 'failed' ? 'warn' : 'more'} size={18} />
        )}
      </span>
      <span dir="auto" className="block truncate text-[13px]">
        {name}
      </span>
      <span className="block text-xs text-muted-foreground">{formatFullDate(tried.created)}</span>
      {children}
    </>
  );
}
