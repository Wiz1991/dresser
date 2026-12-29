import { useState } from 'react';
import type { Item, SavedOutfit } from '../../../../domain/types.ts';
import { OutfitPicture } from '../../components/outfit/OutfitPicture.tsx';
import { SidePanel, type SidePanelProps } from '../../components/SidePanel.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { SheetInPlace } from '../../components/ui/Sheet.tsx';
import { openTryOn } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { getStatusText, getWornNote, hasAbility } from '../../lib/words.ts';
import { LookPieces } from './LookPieces.tsx';
import { describeLook, findNotReady, type Look } from './looks.ts';
import { NameOutfitSheet } from './NameOutfitSheet.tsx';
import { PickSheet } from './PickSheet.tsx';
import { SaveOutfitButton } from './SaveOutfitButton.tsx';

function WearButton({
  look,
  missing,
  onWorn,
}: {
  look: Look;
  missing: Item[];
  onWorn: () => void;
}) {
  const { submitChange } = useApp();

  const wear = async () => {
    const ids = look.items.map(item => item.id);
    if (await submitChange('POST', '/api/wear', { ids, occ: look.occ }, 'Wearing')) {
      onWorn();
    }
  };

  if (!missing.length) {
    return (
      <Button onClick={wear}>
        <Icon name="ok" />
        Wear today
      </Button>
    );
  }

  const isInWash = missing.some(item => item.status === 'basket' || item.status === 'washing');

  return isInWash ? (
    <Button href="#laundry">
      <Icon name="washing" size={18} />
      See laundry
    </Button>
  ) : null;
}

interface SavedOutfitButtonsProps {
  saved: SavedOutfit;
  onChange: () => void;
  onRename: () => void;
  onDeleted?: () => void;
}

function SavedOutfitButtons({ saved, onChange, onRename, onDeleted }: SavedOutfitButtonsProps) {
  const { submitChange } = useApp();

  const remove = async () => {
    const url = `/api/outfits/${encodeURIComponent(saved.id)}`;
    if (await submitChange('DELETE', url, undefined, 'Deleted')) {
      onDeleted?.();
    }
  };

  return (
    <>
      <Button variant="outline" onClick={onChange}>
        <Icon name="swap" size={18} />
        Change
      </Button>
      <Button variant="outline" onClick={onRename}>
        <Icon name="edit" size={18} />
        Rename
      </Button>
      <Button variant="outline" onClick={remove}>
        <Icon name="trash" size={18} />
        Delete
      </Button>
    </>
  );
}

function ChangeOutfitSheet({ saved, close }: { saved: SavedOutfit; close: () => void }) {
  const { state, submitChange, getItem } = useApp();
  const url = `/api/outfits/${encodeURIComponent(saved.id)}`;

  return (
    <SheetInPlace value={false}>
      <PickSheet
        title={`Change ${saved.name}`}
        items={state.items.filter(item => item.status !== 'away' || saved.ids.includes(item.id))}
        chosen={saved.ids.filter(getItem)}
        action="Save"
        atLeast={2}
        onSave={ids => submitChange('PATCH', url, { ids }, 'Saved')}
        close={close}
      />
    </SheetInPlace>
  );
}

interface LookBodyProps {
  look: Look;
  close: () => void;
  onDeleted?: () => void;
}

export function LookActions({
  look,
  missing,
  close,
  onDeleted,
}: LookBodyProps & { missing: Item[] }) {
  const { state } = useApp();
  const [isNaming, setIsNaming] = useState(false);
  const [isChanging, setIsChanging] = useState(false);
  const { items, saved } = look;

  return (
    <>
      <div className="grid gap-2">
        <WearButton look={look} missing={missing} onWorn={close} />
        <div className="flex flex-wrap gap-2 *:grow has-[>:nth-child(4)]:*:basis-[40%]">
          {hasAbility(state, 'tryon') && (
            <Button variant="outline" href={openTryOn(items)}>
              <Icon name="person" size={18} />
              Try on
            </Button>
          )}
          {saved ? (
            <SavedOutfitButtons
              saved={saved}
              onChange={() => setIsChanging(true)}
              onRename={() => setIsNaming(true)}
              onDeleted={onDeleted}
            />
          ) : (
            <SaveOutfitButton items={items} />
          )}
        </div>
      </div>
      {isChanging && saved && (
        <ChangeOutfitSheet saved={saved} close={() => setIsChanging(false)} />
      )}
      {isNaming && <NameOutfitSheet items={items} saved={saved} close={() => setIsNaming(false)} />}
    </>
  );
}

export function LookBody({ look, close, onDeleted }: LookBodyProps) {
  const { state } = useApp();
  const { items } = look;
  const missing = findNotReady(items, state);
  const isMissing = (item: Item) => missing.includes(item);

  return (
    <>
      <div className="stage -mx-5 -mt-1 p-3 lg:mx-0 lg:mt-0 lg:rounded-lg">
        <OutfitPicture
          items={items}
          shape="wide"
          pictureWidth={640}
          className="h-[min(40dvh,340px)]"
          isFaded={isMissing}
        />
      </div>
      <p className="-mt-1 text-sm text-muted-foreground">{describeLook(items, state)}</p>
      <LookActions look={look} missing={missing} close={close} onDeleted={onDeleted} />
      <LookPieces
        items={items}
        isFaded={isMissing}
        describe={item =>
          isMissing(item) ? getStatusText(item, state.settings) : getWornNote(item, state)
        }
      />
    </>
  );
}

interface LookPanelProps extends LookBodyProps, Pick<SidePanelProps, 'title' | 'back'> {}

export const LookPanel = ({ look, title, back, close, onDeleted }: LookPanelProps) => (
  <SidePanel title={title} back={back} close={close}>
    <LookBody look={look} close={close} onDeleted={onDeleted} />
  </SidePanel>
);
