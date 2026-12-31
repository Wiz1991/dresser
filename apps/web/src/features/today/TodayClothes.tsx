import { formatDryTime } from '@komoda/domain/laundry/availability.ts';
import { getOutfitReason, getStylingTips } from '@komoda/domain/outfits/advice.ts';
import { getOutfitName, getPieces } from '@komoda/domain/outfits/outfit.ts';
import type { Item, State } from '@komoda/domain/types.ts';
import { useEffect } from 'react';
import { LaundryButton } from '../../components/LaundryButton.tsx';
import {
  PieceNames,
  Stage,
  StagePicture,
  type StagePiece,
} from '../../components/stage/OutfitStage.tsx';
import { StageMessage } from '../../components/stage/StageMessage.tsx';
import { StageTabs } from '../../components/stage/StageTabs.tsx';
import { StyleSelect } from '../../components/stage/StyleSelect.tsx';
import { showTab } from '../../components/stage/stage.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { countEvent } from '../../lib/analytics.ts';
import { describeGarment } from '../../lib/garment.ts';
import { Reveal } from '../../lib/motion/moving.tsx';
import { openTryOn } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { getStatusText, getWornNote, hasAbility } from '../../lib/words.ts';
import { SaveOutfitButton } from '../wardrobe/SaveOutfitButton.tsx';
import { explainNothing } from './no-outfit-message.ts';
import type { Suggestion } from './suggestion.ts';
import type { Today } from './use-today.ts';

function NothingToWear({ suggestion }: { suggestion: Suggestion }) {
  const { state } = useApp();
  const { code, title, drawing, toWash, link } = explainNothing(state, suggestion, at =>
    formatDryTime(at, state.now),
  );

  useEffect(() => countEvent('no outfit', { reason: code }), [code]);

  if (toWash?.length) {
    return (
      <StageMessage text={title} drawing={drawing}>
        <Button size="sm" href="#laundry">
          <Icon name="basket" />
          Laundry
        </Button>
      </StageMessage>
    );
  }

  return (
    <StageMessage text={title} drawing={drawing}>
      {link && (
        <Button variant="outline" size="sm" href={link[0]}>
          {link[1]}
        </Button>
      )}
    </StageMessage>
  );
}

const NoHomeClothes = ({ onChoose }: { onChoose: () => void }) => (
  <StageMessage text="What do you wear at home?" drawing="hangers">
    <Button size="sm" onClick={onChoose}>
      <Icon name="wardrobe" />
      Choose
    </Button>
  </StageMessage>
);

function listWornPieces(today: Today, state: State): StagePiece[] {
  const { did } = today.outside!;

  return today.worn.map(item => {
    const isDealtWith = !!did[item.id];

    return {
      item,
      isFaded: isDealtWith,
      note: isDealtWith ? describeGarment(item, state) : getWornNote(item, state),
      onOpen: isDealtWith ? undefined : () => today.openSwap(item),
    };
  });
}

function listHomePieces(today: Today, state: State): StagePiece[] {
  const { items, on } = today.atHome;
  const isOff = (item: Item) => !today.outside && (!on?.ids.includes(item.id) || !!on.did[item.id]);

  return items.map(item => ({
    item,
    isFaded: isOff(item),
    note: isOff(item) ? describeGarment(item, state) : getWornNote(item, state),
    onOpen: () => today.openHomePiece(item),
    action: !isOff(item) && !today.outside && !today.isChanging(item) && (
      <LaundryButton item={item} outing={on?.id} />
    ),
  }));
}

function listSuggestedPieces({ outfit, suggestion, openSwap }: Today, state: State): StagePiece[] {
  const { needs } = suggestion;

  return getPieces(outfit ?? {}).map(item => ({
    item,
    isFaded: needs.includes(item),
    note: needs.includes(item) ? getStatusText(item, state.settings) : getWornNote(item, state),
    onOpen: () => openSwap(item),
  }));
}

const LISTS = { worn: listWornPieces, home: listHomePieces, suggestion: listSuggestedPieces };

export function useTodayPieces(today: Today): StagePiece[] {
  const { state } = useApp();

  return LISTS[today.view](today, state).map(piece => ({
    ...piece,
    isOpen: today.isChanging(piece.item),
  }));
}

interface ClothesProps {
  today: Today;
  pieces: StagePiece[];
}

const Nothing = ({ today }: { today: Today }) =>
  today.view === 'home' ? (
    <NoHomeClothes onChoose={today.openHomeClothes} />
  ) : (
    <NothingToWear suggestion={today.suggestion} />
  );

function StageTools({ today, pieces }: ClothesProps) {
  const { state } = useApp();
  const { stage, close, atHome, outside } = today;
  const items = pieces.map(({ item }) => item);
  const isOnNow = today.view === 'home' && !!atHome.on && !outside;

  return (
    <div className="flex min-h-11 items-center gap-1">
      {stage.tab === 'out' && <StyleSelect stage={stage} onChoose={close} />}
      {isOnNow && <span className="text-[15px] font-medium">On now</span>}
      <span className="flex-1" />
      {hasAbility(state, 'tryon') && items.length > 0 && (
        <Button variant="ghost" className="px-3" href={openTryOn(items)}>
          <Icon name="person" size={18} />
          Try on
        </Button>
      )}
      <SaveOutfitButton key={items.map(item => item.id).join()} items={items} isIcon />
    </div>
  );
}

export function TodayStage({ today, pieces }: ClothesProps) {
  const { stage, close } = today;

  return (
    <section aria-label="What to wear" className="min-w-0">
      <Stage className="-mt-3 pt-2 pb-3 lg:mt-0 lg:px-5 lg:pt-3">
        <StageTabs
          stage={stage}
          onChoose={tab => {
            close();
            showTab(stage, tab);
          }}
        />
        <Reveal className="mt-1">
          <div key={stage.tab === 'home' ? 'home' : stage.chosen.key}>
            <StageTools today={today} pieces={pieces} />
            {pieces.length > 0 ? <StagePicture pieces={pieces} /> : <Nothing today={today} />}
          </div>
        </Reveal>
      </Stage>
    </section>
  );
}

function StylingTips({ today: { outfit, suggestion } }: { today: Today }) {
  if (!outfit) {
    return null;
  }

  const { context } = suggestion;
  const tips = [getOutfitReason(outfit, context), getStylingTips(outfit, context)[0]];

  return (
    <div className="mt-2 grid gap-1 text-sm text-muted-foreground empty:hidden">
      {tips
        .filter(tip => !!tip)
        .map(tip => (
          <p key={tip}>{tip}</p>
        ))}
    </div>
  );
}

export function PieceList({ today, pieces }: ClothesProps) {
  if (!pieces.length) {
    return null;
  }

  return (
    <div role="region" aria-label={today.outfit ? getOutfitName(today.outfit) : 'Items'}>
      <PieceNames
        pieces={pieces}
        onAdd={today.view === 'home' ? () => today.openHomePiece() : undefined}
      />
      <StylingTips today={today} />
    </div>
  );
}
