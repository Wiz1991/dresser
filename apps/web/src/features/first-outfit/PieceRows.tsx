import { SLOT_NAMES, SLOTS, TYPES } from '@komoda/domain/clothes/kinds.ts';
import type { GarmentType, Item } from '@komoda/domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { ChoiceSelect } from '../../components/ui/select.tsx';
import { MovingList } from '../../lib/motion/moving.tsx';
import { getReviewLink, suggestDraftName } from '../add/drafts/draft-words.ts';
import type { Drafts } from '../add/drafts/use-drafts.ts';
import { HeldPhotoRow } from '../add/ProgressRows.tsx';
import type { PhotographedPiece } from './use-first-pieces.ts';

const KINDS = [...SLOTS, 'base' as const].map(
  slot =>
    [
      SLOT_NAMES[slot],
      Object.entries(TYPES)
        .filter(([, kind]) => kind.slot === slot)
        .map(([type, { label }]) => [type, label] as const),
    ] as const,
);

interface KindSelectProps {
  draftId: string;
  item: Partial<Item>;
  drafts: Drafts;
  label: string;
}

interface PieceProps {
  piece: PhotographedPiece;
  drafts: Drafts;
}

const KindSelect = ({ draftId, item, drafts, label }: KindSelectProps) => (
  <ChoiceSelect
    groups={KINDS}
    value={item.type ?? ''}
    placeholder="Choose"
    aria-label={label}
    className={item.type ? 'w-32 shrink-0 max-[380px]:w-full' : 'w-full'}
    onChange={type => drafts.edit(draftId, { type: type as GarmentType })}
  />
);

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
    return <KindSelect draftId={draft.id} item={item} drafts={drafts} label="What is this?" />;
  }

  const name = item.name || suggestDraftName(item);

  return (
    <span className="flex items-center gap-2 max-[380px]:flex-col max-[380px]:items-stretch max-[380px]:gap-0 max-[380px]:py-2">
      <a
        href={href}
        aria-label={`Change ${name}`}
        className="flex min-h-11 min-w-0 flex-1 items-center text-[15px] underline-offset-4 hover:underline"
      >
        <span className="truncate">{name}</span>
      </a>
      <KindSelect draftId={draft.id} item={item} drafts={drafts} label={`Type of ${name}`} />
    </span>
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
