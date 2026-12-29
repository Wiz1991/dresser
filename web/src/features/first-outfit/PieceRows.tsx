import { SLOT_NAMES, SLOTS, TYPES } from '../../../../domain/clothes/kinds.ts';
import type { GarmentType } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { ChoiceSelect } from '../../components/ui/select.tsx';
import { MovingList } from '../../lib/motion/moving.tsx';
import { getReviewLink, suggestDraftName } from '../add/drafts/draft-words.ts';
import type { Drafts } from '../add/drafts/use-drafts.ts';
import { HeldPhotoRow } from '../add/ProgressRows.tsx';
import type { PhotographedPiece } from './use-first-pieces.ts';

const KINDS = SLOTS.map(
  slot =>
    [
      SLOT_NAMES[slot],
      Object.entries(TYPES)
        .filter(([, kind]) => kind.slot === slot)
        .map(([type, { label }]) => [type, label] as const),
    ] as const,
);

interface PieceProps {
  piece: PhotographedPiece;
  drafts: Drafts;
}

function PieceAnswer({ piece: { item, draft, state }, drafts }: PieceProps) {
  if (state === 'reading' || !draft) {
    return <Spinner label={draft?.step ?? 'Reading'} />;
  }

  const href = getReviewLink(draft.id);

  if (draft.candidates?.length) {
    return (
      <Button variant="outline" size="sm" href={href}>
        Choose which one
      </Button>
    );
  }

  if (!item.type) {
    return (
      <ChoiceSelect
        groups={KINDS}
        value=""
        placeholder="What is this?"
        aria-label="What is this?"
        onChange={type => drafts.edit(draft.id, { type: type as GarmentType })}
      />
    );
  }

  const name = item.name || suggestDraftName(item);

  return (
    <a
      href={href}
      aria-label={`Change ${name}`}
      className="flex min-h-11 items-center gap-2 text-[15px] underline-offset-4 hover:underline"
    >
      <span className="truncate">{name}</span>
      <Icon name="edit" size={16} stroke="var(--muted-foreground)" />
    </a>
  );
}

const PieceRow = ({ piece, drafts }: PieceProps) => (
  <li className="flex min-h-15 items-center gap-3">
    <span className="size-11 shrink-0">
      {piece.picture && (
        <img src={piece.picture} alt="" className="garment size-full object-contain" />
      )}
    </span>
    <span className="min-w-0 flex-1">
      <PieceAnswer piece={piece} drafts={drafts} />
    </span>
    {piece.draft && (
      <IconButton
        icon="close"
        label="Delete photo"
        iconSize={18}
        onClick={() => drafts.remove(piece.draft!)}
      />
    )}
  </li>
);

interface PieceRowsProps {
  pieces: PhotographedPiece[];
  drafts: Drafts;
}

export const PieceRows = ({ pieces, drafts }: PieceRowsProps) => (
  <MovingList aria-label="Your photos" className="mt-3 divide-y border-y empty:hidden">
    {pieces.map(piece =>
      piece.garment && piece.state === 'held' ? (
        <HeldPhotoRow key={piece.id} garment={piece.garment} />
      ) : (
        <PieceRow key={piece.id} piece={piece} drafts={drafts} />
      ),
    )}
  </MovingList>
);
