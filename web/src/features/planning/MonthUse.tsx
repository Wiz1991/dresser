import { type ReactNode, useMemo, useState } from 'react';
import type { Item, State } from '../../../../domain/types.ts';
import { GarmentPile } from '../../components/outfit/GarmentPile.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { formatCount } from '../../lib/words.ts';
import { countWearing } from './month.ts';

interface UseRowProps {
  title: string;
  text: string;
  item: Item;
  onOpen: () => void;
}

const UseRow = ({ title, text, item, onOpen }: UseRowProps) => (
  <li>
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full press-row items-center gap-3 py-2.5 text-left"
    >
      <GarmentPile items={[item]} className="h-14 w-18" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px]">{title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">{text}</span>
      </span>
      <Icon name="next" size={18} />
    </button>
  </li>
);

const PieceLink = ({ item, children }: { item: Item; children?: ReactNode }) => (
  <li>
    <a
      href={`#item-${encodeURIComponent(item.id)}`}
      className="flex min-h-14 press-row items-center gap-3 py-1.5 text-[15px] no-underline"
    >
      <GarmentPile items={[item]} className="h-14 w-14" />
      <span dir="auto" className="min-w-0 flex-1 truncate">
        {item.name}
      </span>
      {children && <span className="text-[13px] text-muted-foreground">{children}</span>}
    </a>
  </li>
);

const formatDays = (days: number) => formatCount(days, 'day');

export function MonthUse({ state, days }: { state: State; days: number[] }) {
  const [open, setOpen] = useState<'worn' | 'unworn' | null>(null);
  const { worn, unworn } = useMemo(() => countWearing(state, days), [state, days]);
  const total = worn.length + unworn.length;
  const isAhead = days[0] > state.now;

  if (isAhead || !worn.length) {
    return null;
  }

  const [most] = worn;

  return (
    <>
      <ul aria-label="Worn this month" className="divide-y">
        <UseRow
          title="Worn most"
          text={`${most.item.name}, ${formatDays(most.days)}`}
          item={most.item}
          onOpen={() => setOpen('worn')}
        />
        {unworn.length > 0 && (
          <UseRow
            title="Not worn"
            text={`${unworn.length} of ${formatCount(total, 'piece')}`}
            item={unworn[0]}
            onOpen={() => setOpen('unworn')}
          />
        )}
      </ul>
      {open === 'worn' && (
        <Sheet title="Worn most" close={() => setOpen(null)}>
          <ol className="divide-y">
            {worn.map(({ item, days: count }) => (
              <PieceLink key={item.id} item={item}>
                {formatDays(count)}
              </PieceLink>
            ))}
          </ol>
        </Sheet>
      )}
      {open === 'unworn' && (
        <Sheet title="Not worn" close={() => setOpen(null)}>
          <ul className="divide-y">
            {unworn.map(item => (
              <PieceLink key={item.id} item={item} />
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}
