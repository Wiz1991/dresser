import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { cn } from '../../lib/cn.ts';
import type { Row } from './outfit-rows.ts';

const ITEM_WIDTH = 144;
const SETTLES_AFTER = 110;

const HEIGHTS: Record<Row['name'], string> = {
  outer: 'h-[13dvh] min-h-24',
  mid: 'h-[12dvh] min-h-22',
  top: 'h-[12dvh] min-h-22',
  bottom: 'h-[15dvh] min-h-28',
  shoes: 'h-[7.5dvh] min-h-14',
  extra: 'h-[7.5dvh] min-h-14',
};

interface SwipeRowProps {
  row: Row;
  items: Item[];
  chosen?: Item;
  isLocked: boolean;
  isFaded: (item: Item) => boolean;
  onChoose: (item?: Item) => void;
  onLock: () => void;
}

export function SwipeRow({
  row,
  items,
  chosen,
  isLocked,
  isFaded,
  onChoose,
  onLock,
}: SwipeRowProps) {
  const list = useRef<HTMLUListElement>(null);
  const timer = useRef(0);
  const isPlaced = useRef(false);
  const goal = useRef<number | null>(null);
  const choices = [...(row.isOptional ? [undefined] : []), ...items];
  const index = Math.max(0, choices.indexOf(chosen));

  useLayoutEffect(() => {
    goal.current = index * ITEM_WIDTH;

    list.current?.scrollTo({
      left: goal.current,
      behavior: isPlaced.current ? 'smooth' : 'instant',
    });

    isPlaced.current = true;
  }, [index, choices.length]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const takeOver = () => {
    goal.current = null;
  };

  const settle = () => {
    if (goal.current !== null) {
      list.current!.scrollTo({ left: goal.current, behavior: 'instant' });
      goal.current = null;
      return;
    }

    const at = Math.round(list.current!.scrollLeft / ITEM_WIDTH);
    const middle = choices[Math.min(choices.length - 1, Math.max(0, at))];

    if (middle !== chosen) {
      onChoose(middle);
    }
  };

  const waitForRest = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(settle, SETTLES_AFTER);
  };

  return (
    <li aria-label={row.title} className="relative">
      <ul
        ref={list}
        aria-label={row.title}
        onScroll={waitForRest}
        onPointerDown={takeOver}
        onWheel={takeOver}
        onKeyDown={takeOver}
        className={cn(
          'flex snap-x snap-mandatory overscroll-x-contain px-[calc(50%-72px)] [scrollbar-width:none]',
          isLocked ? 'overflow-x-hidden' : 'overflow-x-auto',
        )}
      >
        {choices.map(item => {
          const isOn = item === chosen;

          return (
            <li key={item?.id ?? 'none'} className="w-36 shrink-0 snap-center">
              <button
                type="button"
                aria-label={item?.name ?? `No ${row.title.toLowerCase()}`}
                aria-pressed={isOn}
                disabled={isLocked && !isOn}
                onClick={() => onChoose(item)}
                className={cn(
                  'grid w-full place-items-center p-1.5 text-[13px] transition-opacity duration-200',
                  HEIGHTS[row.name],
                  !isOn && 'opacity-40',
                )}
              >
                {item ? (
                  <GarmentPicture
                    item={item}
                    width={320}
                    alt=""
                    isEager
                    className={cn(
                      'size-full min-h-0 object-contain',
                      isFaded(item) && 'opacity-45',
                    )}
                  />
                ) : (
                  <span className="text-muted-foreground">None</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <IconButton
        icon="lock"
        label={`Keep ${row.title.toLowerCase()}`}
        iconSize={18}
        variant={isLocked ? 'default' : 'ghost'}
        aria-pressed={isLocked}
        onClick={onLock}
        className="absolute top-1/2 left-[calc(50%+76px)] -translate-y-1/2 rounded-full"
      />
    </li>
  );
}
