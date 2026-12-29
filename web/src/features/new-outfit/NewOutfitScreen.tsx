import { useMemo, useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { Page } from '../../components/Page.tsx';
import { ScreenHeader } from '../../components/ScreenHeader.tsx';
import { Stage } from '../../components/stage/OutfitStage.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Checkbox } from '../../components/ui/checkbox.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { navigate, watchLeaving } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { useSuggestion } from '../today/use-suggestion.ts';
import { findNotReady, findStyle } from '../wardrobe/looks.ts';
import { SaveOutfitButton } from '../wardrobe/SaveOutfitButton.tsx';
import {
  type Chosen,
  chooseFrom,
  isDressed,
  isWhole,
  listChosen,
  listRowItems,
  ROWS,
  type RowName,
  shuffleRows,
} from './outfit-rows.ts';
import { SwipeRow } from './SwipeRow.tsx';

function useNewOutfit() {
  const { state, submitChange, showToast } = useApp();
  const { items: owned, context, outfit } = useSuggestion(state);
  const [isCleanOnly, setIsCleanOnly] = useState(true);
  const [picked, setPicked] = useState<Chosen>(() => chooseFrom(outfit ?? {}));
  const [locked, setLocked] = useState<RowName[]>([]);
  const notReady = useMemo(() => new Set(findNotReady(owned, state)), [owned, state]);
  const items = isCleanOnly ? owned.filter(item => !notReady.has(item)) : owned;

  const rows = ROWS.map(row => ({ ...row, items: listRowItems(row, items, context) })).filter(
    row => row.items.length > 0,
  );

  const findShown = ({ name, isOptional, items: shown }: (typeof rows)[number]) =>
    shown.find(item => item.id === picked[name]?.id) ?? (isOptional ? undefined : shown[0]);

  const chosen: Chosen = Object.fromEntries(
    rows.flatMap(row => {
      const item = findShown(row);
      return item ? [[row.name, item]] : [];
    }),
  );

  const pieces = listChosen(chosen);

  return {
    hasClothes: owned.length > 0,
    rows: rows.filter(({ name }) => name !== 'bottom' || !isDressed(chosen)),
    chosen,
    pieces,
    locked,
    isCleanOnly,
    setIsCleanOnly,
    isFaded: (item: Item) => notReady.has(item),
    isWhole: isWhole(chosen),
    canWear: isWhole(chosen) && !pieces.some(item => notReady.has(item)),
    choose: (name: RowName, item?: Item) => setPicked({ ...chosen, [name]: item }),
    toggleLock: (name: RowName) =>
      setLocked(locked.includes(name) ? locked.filter(one => one !== name) : [...locked, name]),
    shuffle: () => {
      const next = shuffleRows({ items, context, chosen, locked });

      if (next) {
        setPicked(next);
      } else {
        showToast('No other outfit');
      }
    },
    wear: async () => {
      const hasLeft = watchLeaving();
      const outfit = { ids: pieces.map(({ id }) => id), occ: findStyle(pieces) };
      const answer = await submitChange('POST', '/api/wear', outfit, 'Wearing');

      if (answer && !hasLeft()) {
        navigate('today');
      }
    },
  };
}

const NothingToChoose = ({ hasClothes }: { hasClothes: boolean }) =>
  hasClothes ? (
    <EmptyState title="Nothing clean" drawing="hangers">
      <Button href="#laundry">
        <Icon name="basket" />
        Laundry
      </Button>
    </EmptyState>
  ) : (
    <EmptyState title="No clothes yet" drawing="empty">
      <Button href="#add">
        <Icon name="plus" />
        Add clothes
      </Button>
    </EmptyState>
  );

export function NewOutfitScreen() {
  const make = useNewOutfit();

  return (
    <Page>
      <div className="mx-auto lg:max-w-2xl">
        <ScreenHeader isAlone>
          <IconButton
            icon="close"
            label="Close"
            href="#wardrobe-outfits"
            className="-ml-3 shrink-0"
          />
          <h1 className="mr-auto text-lg font-medium">New outfit</h1>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Checkbox checked={make.isCleanOnly} onCheckedChange={make.setIsCleanOnly} />
            Clean only
          </label>
        </ScreenHeader>
        {make.rows.length > 0 ? (
          <>
            <Stage className="-mt-4 overflow-hidden px-0 py-3 lg:mt-0 lg:px-0">
              <ul aria-label="Clothes" className="grid gap-1">
                {make.rows.map(row => (
                  <SwipeRow
                    key={row.name}
                    row={row}
                    items={row.items}
                    chosen={make.chosen[row.name]}
                    isLocked={make.locked.includes(row.name)}
                    isFaded={make.isFaded}
                    onChoose={item => make.choose(row.name, item)}
                    onLock={() => make.toggleLock(row.name)}
                  />
                ))}
              </ul>
            </Stage>
            <div className="sticky bottom-[calc(54px+env(safe-area-inset-bottom,0px))] max-[19rem]:static max-[19rem]:mb-0 z-10 -mx-4 -mb-[calc(4.5rem-54px+.75rem)] flex flex-wrap gap-2 bg-background px-4 py-3 lg:bottom-0 lg:mx-0 lg:mb-0 lg:px-0">
              <Button
                variant="outline"
                className="flex-1 max-[19rem]:min-w-fit"
                onClick={make.shuffle}
              >
                <Icon name="shuffle" size={18} />
                Shuffle
              </Button>
              <SaveOutfitButton
                key={make.pieces.map(({ id }) => id).join()}
                className="flex-1 max-[19rem]:min-w-fit"
                items={make.isWhole ? make.pieces : []}
              />
              <Button
                className="flex-[1_0_100%] [@media(max-height:500px)]:flex-1"
                disabled={!make.canWear}
                onClick={make.wear}
              >
                <Icon name="ok" />
                Wear this
              </Button>
            </div>
          </>
        ) : (
          <NothingToChoose hasClothes={make.hasClothes} />
        )}
      </div>
    </Page>
  );
}
