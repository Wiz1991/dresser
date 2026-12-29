import type { ReactNode } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { cn } from '../../lib/cn.ts';
import { OutfitPicture } from '../outfit/OutfitPicture.tsx';
import { Icon } from '../ui/Icon.tsx';

export interface StagePiece {
  item: Item;
  note?: string;
  isFaded?: boolean;
  isOpen?: boolean;
  onOpen?: () => void;
  action?: ReactNode;
}

export const Stage = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('stage -mx-4 px-4 lg:mx-0 lg:rounded-lg', className)}>{children}</div>
);

export function StagePicture({ pieces }: { pieces: StagePiece[] }) {
  const find = (item: Item) => pieces.find(piece => piece.item === item);

  return (
    <OutfitPicture
      items={pieces.map(({ item }) => item)}
      shape="wide"
      pictureWidth={640}
      className="-mx-2 h-[min(46dvh,370px)] sm:h-[min(56dvh,520px)] lg:h-[min(62dvh,640px)]"
      isFaded={item => !!find(item)?.isFaded}
      isChosen={item => !!find(item)?.isOpen}
      onPick={item => find(item)?.onOpen?.()}
    />
  );
}

const PieceWords = ({ item, note, isFaded }: StagePiece) => (
  <>
    <span className={cn('block truncate text-[15px]', isFaded && 'text-muted-foreground')}>
      {item.name}
    </span>
    <span className="block min-h-[18px] truncate text-[13px] text-muted-foreground">{note}</span>
  </>
);

interface PieceNamesProps {
  pieces: StagePiece[];
  onAdd?: () => void;
}

const PieceName = (piece: StagePiece) =>
  piece.onOpen ? (
    <button
      type="button"
      aria-label={`Change ${piece.item.name}`}
      aria-expanded={!!piece.isOpen}
      onClick={piece.onOpen}
      className={cn(
        'min-h-11 min-w-0 flex-1 press-row text-left underline-offset-4 hover:underline',
        piece.isOpen && 'underline',
      )}
    >
      <PieceWords {...piece} />
    </button>
  ) : (
    <div className="min-h-11">
      <PieceWords {...piece} />
    </div>
  );

export const PieceNames = ({ pieces, onAdd }: PieceNamesProps) => (
  <div
    role="group"
    aria-label="Pieces"
    className={cn(
      'grid gap-x-4 gap-y-1 leading-5',
      pieces.some(({ action }) => action)
        ? 'sm:grid-cols-2 lg:grid-cols-1'
        : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-2',
    )}
  >
    {pieces.map(piece => (
      <div key={piece.item.id} className="flex min-w-0 items-center justify-between gap-3">
        <PieceName {...piece} />
        {piece.action}
      </div>
    ))}
    {onAdd && (
      <button
        type="button"
        onClick={onAdd}
        className="flex min-h-11 press-row items-center gap-2 text-[15px]"
      >
        <Icon name="plus" size={18} />
        Add
      </button>
    )}
  </div>
);
