import { useState } from 'react';
import { type Deal, type Item, type State } from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { ShopPicture } from '../../components/RemotePicture.tsx';
import { SectionHeading } from '../../components/SectionHeading.tsx';
import { SIDE_COLUMN } from '../../components/SidePanel.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { MovingList } from '../../lib/motion/moving.tsx';
import { navigate } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { useWide } from '../../lib/use-is-wide.ts';
import { hasAbility } from '../../lib/words.ts';
import { findProductTryOn } from '../try-on/try-ons.ts';
import { keepDraft } from './check-draft.ts';
import { FindsSection } from './FindsSection.tsx';
import { LinkForm } from './LinkForm.tsx';
import { getKeptOpened, keepOpened, type OpenedProduct } from './opened-product.ts';
import { isBroken, WatchCard } from './PriceAlerts.tsx';
import { ProductPanel } from './ProductPanel.tsx';
import { getFoundAt } from './sort-deals.ts';
import { PRODUCT_GRID, ShopPrice, WantedCard } from './WantedCard.tsx';

const REPLACE_TAG = /^(replace|replace soon|buy again|buy another|wanted|look for)$/i;
const findReplaceTag = (item: Item) => item.tags.find(tag => REPLACE_TAG.test(tag));

function ReplacementCard({ item }: { item: Item }) {
  const reason = /^replace/i.test(findReplaceTag(item) ?? '') ? 'Replace' : 'Buy again';

  return (
    <WantedCard
      title={item.name}
      onOpen={() => navigate(getGarmentLink(item).slice(1))}
      picture={<GarmentPicture item={item} alt="" isTile />}
    >
      {[reason, item.size].filter(Boolean).join(', ')}
    </WantedCard>
  );
}

interface SavedFindProps {
  deal: Deal;
  isOn: boolean;
  onOpen: () => void;
}

function SavedFind({ deal, isOn, onOpen }: SavedFindProps) {
  const { state } = useApp();
  const triedOn = findProductTryOn(state, deal.url);

  return (
    <WantedCard
      title={deal.title}
      isOn={isOn}
      onOpen={onOpen}
      picture={
        triedOn?.media ? (
          <ShopPicture id={triedOn.media} alt="On you, made by AI" />
        ) : (
          <ShopPicture id={deal.image} isTile />
        )
      }
      price={
        deal.verified && <ShopPrice price={deal.price} before={deal.was} currency={deal.currency} />
      }
    >
      <span className="block">{deal.shop}</span>
      {!deal.verified && <span className="block">See price in shop</span>}
      {deal.inStock === false && (
        <span className="block text-destructive">
          {deal.size ? `Size ${deal.size} sold out` : 'Sold out'}
        </span>
      )}
    </WantedCard>
  );
}

function listWanted(state: State) {
  const isWatched = (deal: Deal) => state.watches.some(watch => watch.id === deal.watchId);

  const fromShops = [
    ...state.watches.map(watch => ({ watch, at: watch.created ?? 0, isFirst: isBroken(watch) })),
    ...state.deals
      .filter(deal => deal.state === 'saved' && !isWatched(deal))
      .map(deal => ({ deal, at: getFoundAt(deal), isFirst: false })),
  ].sort((a, b) => Number(b.isFirst) - Number(a.isFirst) || b.at - a.at);

  return { fromShops, toReplace: state.items.filter(findReplaceTag) };
}

export function countWanted(state: State) {
  const { fromShops, toReplace } = listWanted(state);
  return fromShops.length + toReplace.length;
}

type SavedThing = ReturnType<typeof listWanted>['fromShops'][number];

const toOpened = (thing: SavedThing): OpenedProduct =>
  'watch' in thing
    ? { url: thing.watch.url, watchId: thing.watch.id }
    : { url: thing.deal.url, dealId: thing.deal.id };

interface SavedListProps {
  opened: OpenedProduct | null;
  onOpen: (opened: OpenedProduct) => void;
}

function SavedList({ opened, onOpen }: SavedListProps) {
  const { state } = useApp();
  const { fromShops, toReplace } = listWanted(state);

  return (
    <section aria-label="Saved">
      {countWanted(state) > 0 ? (
        <>
          <SectionHeading title="Saved" note={countWanted(state)} />
          <MovingList className={PRODUCT_GRID}>
            {fromShops.map(thing =>
              'watch' in thing ? (
                <WatchCard
                  key={thing.watch.id}
                  watch={thing.watch}
                  isOn={opened?.watchId === thing.watch.id}
                  onOpen={() => onOpen(toOpened(thing))}
                />
              ) : (
                <SavedFind
                  key={thing.deal.id}
                  deal={thing.deal}
                  isOn={opened?.dealId === thing.deal.id}
                  onOpen={() => onOpen(toOpened(thing))}
                />
              ),
            )}
            {toReplace.map(item => (
              <ReplacementCard key={item.id} item={item} />
            ))}
          </MovingList>
        </>
      ) : (
        <EmptyState title="Nothing saved yet" drawing="parcels">
          <p className="max-w-72 text-sm text-muted-foreground">
            {hasAbility(state, 'tryon')
              ? 'Look up clothes from a shop to check your size, try them on or follow the price'
              : 'Look up clothes from a shop to check your size or follow the price'}
          </p>
        </EmptyState>
      )}
    </section>
  );
}

function useOpened(isWide: boolean) {
  const { state } = useApp();
  const [chosen, setChosen] = useState(getKeptOpened);
  const [first] = listWanted(state).fromShops;
  const opened = chosen ?? (isWide && first ? toOpened(first) : null);

  const open = (next: OpenedProduct | null) => {
    keepOpened(next);
    setChosen(next);
  };

  const close = () => {
    keepDraft(null);
    open(null);
  };

  const openLink = (url: string) => {
    const watchId = state.watches.find(watch => watch.url === url)?.id;
    keepDraft(null);
    open({ url, watchId });
  };

  return { opened, open, openLink, close };
}

export function WantedScreen() {
  const isWide = useWide();
  const { opened, open, openLink, close } = useOpened(isWide);

  const onSaved = (watchId?: string) => {
    if (isWide && opened && watchId) {
      open({ ...opened, watchId });
    } else {
      close();
    }
  };

  return (
    <>
      <div className="col-start-1 grid min-w-0 gap-10 lg:mt-4">
        <LinkForm onOpen={openLink} isQuiet={!!opened} />
        <SavedList opened={isWide ? opened : null} onOpen={open} />
        <FindsSection />
      </div>
      {opened && (
        <div className={isWide ? SIDE_COLUMN : ''}>
          <ProductPanel
            key={opened.url}
            opened={opened}
            isWide={isWide}
            onSaved={onSaved}
            close={close}
          />
        </div>
      )}
    </>
  );
}
