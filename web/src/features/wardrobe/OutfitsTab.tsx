import { useMemo, useState } from 'react';
import {
  countReady,
  getLookPieceName,
  type LookMatch,
  matchLook,
  type WornLook,
} from '../../../../domain/outfits/match-look.ts';
import type { Item, SavedOutfit } from '../../../../domain/types.ts';
import { type LookBoard, type LookPiece, type SavedLook } from '../../../../domain/types.ts';
import { OutfitPicture } from '../../components/outfit/OutfitPicture.tsx';
import { PinPicture } from '../../components/RemotePicture.tsx';

import { SectionHeading } from '../../components/SectionHeading.tsx';
import { SIDE_COLUMN, SidePanel } from '../../components/SidePanel.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { MovingList } from '../../lib/motion/moving.tsx';
import { navigate, watchLeaving } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { useWide } from '../../lib/use-is-wide.ts';
import { hasAbility } from '../../lib/words.ts';
import { FirstOutfit } from '../first-outfit/FirstOutfit.tsx';
import { canMakeOutfit } from '../first-outfit/places.ts';
import { LookActions, LookPanel } from './LookPanel.tsx';
import { LookPieces } from './LookPieces.tsx';
import { describeLook, findNotReady, findStyle } from './looks.ts';

function describePiece(item: Item, { matches, added }: WornLook): string {
  if (added.includes(item)) {
    return 'Added';
  }

  const match = matches.find(one => one.item === item);
  if (match?.inLaundry) {
    return `${match.inLaundry.name} in laundry`;
  }

  return match?.isStandIn ? `Instead of ${getLookPieceName(match.wanted).toLowerCase()}` : '';
}

function WearLookPanel({ look, close }: { look: SavedLook; close: () => void }) {
  const { state } = useApp();
  const worn = useMemo(() => matchLook(look, state), [look, state]);
  const missing = worn.matches.filter(match => !match.item);

  return (
    <SidePanel title="Wear this look" close={close}>
      <div className="grid grid-cols-2 gap-2">
        <span className="block aspect-[4/5] overflow-hidden bg-tile">
          <PinPicture look={look} />
        </span>
        {worn.items.length > 0 && (
          <span className="block aspect-[4/5] bg-tile p-2">
            <OutfitPicture items={worn.items} className="size-full" />
          </span>
        )}
      </div>
      {worn.items.length > 0 && (
        <>
          <LookActions look={{ items: worn.items, occ: look.style }} missing={[]} close={close} />
          <LookPieces
            items={worn.items}
            describe={item => describePiece(item, worn)}
            hasNotesBelow
          />
        </>
      )}
      {missing.length > 0 && <MissingPieces look={look} missing={missing} />}
    </SidePanel>
  );
}

function MissingPieces({ look, missing }: { look: SavedLook; missing: LookMatch[] }) {
  return (
    <section aria-label="Not in your clean clothes">
      <h3 className="mb-2 text-sm font-medium">Missing</h3>
      <ul className="divide-y border-y">
        {missing.map(({ wanted: requested, inLaundry }) => (
          <MissingPiece
            key={requested.type}
            look={look}
            piece={requested}
            note={inLaundry && `${inLaundry.name} in laundry`}
          />
        ))}
      </ul>
    </section>
  );
}

interface MissingPieceProps {
  look: SavedLook;
  piece: LookPiece;
  note?: string;
}

function MissingPiece({ look, piece, note }: MissingPieceProps) {
  const { state, submitChange } = useApp();
  const name = getLookPieceName(piece);
  const isSearching = state.notices.some(notice => notice.key === 'deals:running');

  const find = async () => {
    const hasLeft = watchLeaving();
    const only = `look-${look.id}-${piece.type}`;
    if ((await submitChange('POST', '/api/deals/run', { only })) && !hasLeft()) {
      navigate('wardrobe-wanted');
    }
  };

  return (
    <li className="flex min-h-14 items-center gap-3 text-sm">
      <span
        aria-hidden="true"
        className="size-6 shrink-0 rounded-full border"
        style={{ background: piece.hex }}
      />
      <span className="min-w-0 flex-1">
        {name}
        {note && <span className="block text-[13px] text-muted-foreground">{note}</span>}
      </span>
      {!note && hasAbility(state, 'search') && (
        <Button
          variant="outline"
          size="sm"
          aria-label={`Find ${name.toLowerCase()}`}
          disabled={isSearching}
          onClick={find}
        >
          <Icon name="search" size={16} />
          Find
        </Button>
      )}
    </li>
  );
}

interface BoardLooksProps {
  board: LookBoard;
  openId: string;
  onOpen: (id: string) => void;
}

function BoardLooks({ board, openId, onOpen }: BoardLooksProps) {
  const { state } = useApp();
  const { items, settings, now } = state;

  const ready = useMemo(
    () => countReady(board.looks, { items, settings, now }),
    [board.looks, items, settings, now],
  );

  const describe = ({ id }: SavedLook) => {
    const { have, of } = ready.get(id)!;
    return have === of ? 'All ready' : `${have} of ${of} ready`;
  };

  return (
    <section aria-label="Looks from Pinterest">
      <SectionHeading title="From Pinterest" note={board.name} />
      <MovingList className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
        {board.looks.map(look => (
          <li key={look.id}>
            <button
              type="button"
              aria-pressed={look.id === openId}
              onClick={() => onOpen(look.id)}
              className="group block w-full press-picture text-left"
            >
              <span className="mb-2 block aspect-[4/5] overflow-hidden bg-tile outline-offset-2 outline-foreground group-aria-pressed:outline-2">
                <PinPicture look={look} />
              </span>
              <span className="block text-[13px] text-muted-foreground">{describe(look)}</span>
            </button>
          </li>
        ))}
      </MovingList>
    </section>
  );
}

interface OutfitCardProps {
  outfit: SavedOutfit;
  items: Item[];
  isOpen: boolean;
  onOpen: () => void;
}

function OutfitCard({ outfit, items, isOpen, onOpen }: OutfitCardProps) {
  const { state } = useApp();
  const missing = findNotReady(items, state);

  return (
    <button
      type="button"
      aria-pressed={isOpen}
      onClick={onOpen}
      className="group w-full press-picture text-left"
    >
      <span className="mb-2 block rounded-md bg-tile p-2 outline-offset-2 outline-foreground group-aria-pressed:outline-2">
        <OutfitPicture
          items={items}
          className="h-52 lg:h-64"
          isFaded={item => missing.includes(item)}
        />
      </span>
      <span dir="auto" className="block truncate text-[15px] font-medium">
        {outfit.name}
      </span>
      <span className="block truncate text-[13px] text-muted-foreground">
        {describeLook(items, state)}
      </span>
    </button>
  );
}

const NewOutfitButton = () => (
  <Button href="#make" className="max-lg:h-12 max-lg:w-full">
    <Icon name="plus" />
    New outfit
  </Button>
);

const NoOutfits = () => (
  <EmptyState title="No saved outfits" drawing="hangers">
    <NewOutfitButton />
  </EmptyState>
);

export function OutfitsTab() {
  const { state, getItem } = useApp();
  const { outfits, board } = state;
  const isWide = useWide();
  const [openId, setOpenId] = useState('');
  const looks = board?.looks ?? [];

  if (!outfits.length && !looks.length) {
    return canMakeOutfit(state.items) ? (
      <NoOutfits />
    ) : (
      <FirstOutfit className="col-span-full -mt-4 lg:mt-4" />
    );
  }

  const getItems = (outfit: SavedOutfit) => outfit.ids.flatMap(id => getItem(id) ?? []);
  const inColumn = isWide ? (outfits[0] ?? looks[0]).id : '';
  const isThere = [...outfits, ...looks].some(({ id }) => id === openId);
  const shownId = isThere ? openId : inColumn;
  const shown = outfits.find(({ id }) => id === shownId);
  const shownLook = looks.find(({ id }) => id === shownId);
  const items = shown && getItems(shown);
  const close = () => setOpenId('');

  return (
    <>
      <div>
        <div className="pb-4 empty:hidden lg:mt-4">
          {outfits.length > 0 && (
            <MovingList className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
              {outfits.map(outfit => (
                <li key={outfit.id}>
                  <OutfitCard
                    outfit={outfit}
                    items={getItems(outfit)}
                    isOpen={isWide && outfit === shown}
                    onOpen={() => setOpenId(outfit.id)}
                  />
                </li>
              ))}
            </MovingList>
          )}
        </div>
        <div className="mt-3">
          <NewOutfitButton />
        </div>
        {board && looks.length > 0 && (
          <div className={outfits.length ? 'mt-10' : 'mt-2'}>
            <BoardLooks board={board} openId={shownId} onOpen={setOpenId} />
          </div>
        )}
      </div>
      {(shown || shownLook) && (
        <div className={isWide ? SIDE_COLUMN : ''}>
          {shown && items && (
            <LookPanel
              key={shown.id}
              look={{ items, occ: findStyle(items), saved: shown }}
              title={shown.name}
              close={close}
              onDeleted={close}
            />
          )}
          {shownLook && <WearLookPanel key={shownLook.id} look={shownLook} close={close} />}
        </div>
      )}
    </>
  );
}
