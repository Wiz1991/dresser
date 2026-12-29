import { type ReactNode, useContext } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { GarmentFlag } from '../../components/GarmentFlag.tsx';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Sheet, SheetInPlace } from '../../components/ui/Sheet.tsx';
import { cn } from '../../lib/cn.ts';
import { getGarmentLink } from '../../lib/garment.ts';
import { useApp } from '../../lib/store.tsx';
import { useWide } from '../../lib/use-is-wide.ts';
import { TickMark } from './TickMark.tsx';

export const DIALOG_GRID = 'grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-3 lg:grid-cols-4';

interface GarmentBoxProps {
  item: Item;
  line?: string;
  isRed?: boolean;
  isOn?: boolean;
  isTickable?: boolean;
  isDisabled?: boolean;
  onPick?: () => void;
}

export function GarmentBox({
  item,
  line,
  isRed,
  isOn = false,
  isTickable,
  isDisabled,
  onPick,
}: GarmentBoxProps) {
  const content = (
    <>
      <span className="relative mb-2 grid aspect-[4/5] place-items-center overflow-hidden bg-tile">
        <GarmentPicture
          item={item}
          width={480}
          alt=""
          isTile
          className={onPick ? undefined : 'opacity-40'}
        />
        {!onPick && <GarmentFlag item={item} />}
        {onPick && (isTickable || isOn) && <TickMark isOn={isOn} />}
      </span>
      <span dir="auto" className="block truncate text-sm">
        {item.name}
      </span>
      <span
        className={cn(
          'block truncate text-[13px]',
          isRed ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {line || item.colour}
      </span>
    </>
  );

  return onPick ? (
    <button
      type="button"
      aria-pressed={isOn}
      disabled={isDisabled}
      title={item.name}
      onClick={onPick}
      className="block w-full self-start text-left disabled:opacity-40"
    >
      {content}
    </button>
  ) : (
    <div>{content}</div>
  );
}

interface PieceSheetProps {
  title: string;
  current?: Item;
  ready: Item[];
  unavailable: Item[];
  describe: (item: Item) => string;
  describeUnavailable: (item: Item) => string;
  onPick: (item: Item) => void;
  onTakeOff?: () => void;
  children?: ReactNode;
  close: () => void;
}

export function PieceSheet({
  title,
  current,
  ready,
  unavailable,
  describe,
  describeUnavailable,
  onPick,
  onTakeOff,
  children,
  close,
}: PieceSheetProps) {
  const { state } = useApp();
  const isInPlace = useContext(SheetInPlace);
  const isStrip = !useWide() && isInPlace;
  const grid = isInPlace ? 'grid grid-cols-3 gap-x-2 gap-y-4' : DIALOG_GRID;

  const readyBoxes = ready.map(item => (
    <GarmentBox
      key={item.id}
      item={item}
      isOn={item.id === current?.id}
      line={describe(item)}
      onPick={() => onPick(item)}
    />
  ));

  const unavailableBoxes = unavailable.map(item => (
    <GarmentBox key={item.id} item={item} line={describeUnavailable(item)} />
  ));

  return (
    <Sheet title={title} close={close} isWide>
      {current && (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {state.role !== 'tablet' && (
            <Button variant="outline" href={getGarmentLink(current)}>
              Details
            </Button>
          )}
          {children}
          {onTakeOff && (
            <Button variant="outline" onClick={onTakeOff}>
              Take off
            </Button>
          )}
        </div>
      )}
      {!ready.length && !unavailable.length && <EmptyState title="Nothing here" drawing="empty" />}
      {isStrip && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] *:w-26 *:shrink-0">
          {readyBoxes}
          {unavailableBoxes}
        </div>
      )}
      {!isStrip && ready.length > 0 && <div className={grid}>{readyBoxes}</div>}
      {!isStrip && unavailable.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-medium">Not available</h3>
          <div className={grid}>{unavailableBoxes}</div>
        </section>
      )}
    </Sheet>
  );
}
