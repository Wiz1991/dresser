import { formatDryTime } from '../../../../domain/laundry/availability.ts';
import { getOutfitReason, getStylingTips } from '../../../../domain/outfits/advice.ts';
import { getOutfitName, getPieces } from '../../../../domain/outfits/outfit.ts';
import type { Item } from '../../../../domain/types.ts';
import { AddTile, OutfitGrid, OutfitTile } from '../../components/stage/OutfitTiles.tsx';
import { StageMessage } from '../../components/stage/StageMessage.tsx';
import { StageTabs } from '../../components/stage/StageTabs.tsx';
import { StyleSelect } from '../../components/stage/StyleSelect.tsx';
import { showTab } from '../../components/stage/stage.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { describeGarment } from '../../lib/garment.ts';
import { Reveal } from '../../lib/motion/moving.tsx';
import { useApp } from '../../lib/store.tsx';
import { getStatusText, getWornNote } from '../../lib/words.ts';
import { explainNothing } from './no-outfit-message.ts';
import { type Suggestion } from './suggestion.ts';
import type { Today, View } from './use-today.ts';

function NothingToWear({ suggestion }: { suggestion: Suggestion }) {
  const { state } = useApp();
  const { title, drawing, toWash, link } = explainNothing(state, suggestion, at =>
    formatDryTime(at, state.now),
  );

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

type ClothesProps = { today: Today };

export function TodayClothes({ today }: ClothesProps) {
  const { stage, close } = today;
  const Clothes = CLOTHES[today.view];

  return (
    <section aria-label="What to wear" className="min-w-0">
      <StageTabs
        stage={stage}
        onChoose={tab => {
          close();
          showTab(stage, tab);
        }}
      />
      <Reveal className="mt-3 lg:mt-4">
        <div key={stage.tab === 'home' ? 'home' : stage.chosen.key}>
          {stage.tab === 'out' && (
            <div className="mb-3 flex">
              <StyleSelect stage={stage} onChoose={close} />
            </div>
          )}
          <Clothes today={today} />
        </div>
      </Reveal>
    </section>
  );
}

function WornClothes({ today }: ClothesProps) {
  const { state } = useApp();
  const { did } = today.outside!;

  return (
    <OutfitGrid>
      {today.worn.map((item, index) => {
        const isDealtWith = !!did[item.id];

        return (
          <OutfitTile
            key={item.id}
            item={item}
            count={today.worn.length}
            index={index}
            isFaded={isDealtWith}
            note={isDealtWith ? describeGarment(item, state) : getWornNote(item, state)}
            isOpen={today.isChanging(item)}
            onOpen={isDealtWith ? undefined : () => today.openSwap(item)}
          />
        );
      })}
    </OutfitGrid>
  );
}

function HomeClothes({ today }: ClothesProps) {
  const { state } = useApp();
  const { items, on } = today.atHome;

  if (!items.length) {
    return (
      <StageMessage text="What do you wear at home?" drawing="hangers">
        <Button size="sm" onClick={today.openHomeClothes}>
          <Icon name="wardrobe" />
          Choose
        </Button>
      </StageMessage>
    );
  }

  const isOff = (item: Item) => !today.outside && (!on?.ids.includes(item.id) || !!on.did[item.id]);

  return (
    <OutfitGrid>
      {items.map((item, index) => (
        <OutfitTile
          key={item.id}
          item={item}
          count={items.length}
          index={index}
          isFaded={isOff(item)}
          note={isOff(item) ? describeGarment(item, state) : getWornNote(item, state)}
          isOpen={today.isChanging(item)}
          onOpen={() => today.openHomePiece(item)}
        />
      ))}
      <AddTile onOpen={() => today.openHomePiece()} />
    </OutfitGrid>
  );
}

function SuggestedClothes({ today }: ClothesProps) {
  const { state } = useApp();
  const { outfit, suggestion } = today;
  if (!outfit) {
    return <NothingToWear suggestion={suggestion} />;
  }

  const { needs, context } = suggestion;
  const items = getPieces(outfit);
  const tips = [getOutfitReason(outfit, context), getStylingTips(outfit, context)[0]].filter(
    tip => !!tip,
  );

  return (
    <div role="region" aria-label={getOutfitName(outfit)}>
      <OutfitGrid>
        {items.map((item, index) => (
          <OutfitTile
            key={item.id}
            item={item}
            count={items.length}
            index={index}
            isFaded={needs.includes(item)}
            note={
              needs.includes(item) ? getStatusText(item, state.settings) : getWornNote(item, state)
            }
            isOpen={today.isChanging(item)}
            onOpen={() => today.openSwap(item)}
          />
        ))}
      </OutfitGrid>
      {tips.length > 0 && (
        <div className="mt-3 grid gap-1 text-sm text-muted-foreground">
          {tips.map(tip => (
            <p key={tip}>{tip}</p>
          ))}
        </div>
      )}
    </div>
  );
}

const CLOTHES: Record<View, (props: ClothesProps) => React.ReactNode> = {
  worn: WornClothes,
  home: HomeClothes,
  suggestion: SuggestedClothes,
};
