import { type KeyboardEvent, useState } from 'react';
import { type Settings } from '../../../../domain/types.ts';
import { NumberInput } from '../../components/TextInput.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { useFindsInfo } from '../../lib/finds.ts';
import { MovingList } from '../../lib/motion/moving.tsx';
import { useApp } from '../../lib/store.tsx';
import { hasAbility } from '../../lib/words.ts';
import { FindCard } from './FindCard.tsx';
import { sortNewestFirst } from './sort-deals.ts';

const LONGEST_NAME = 80;
const MOST_SHOPS = 40;

const cleanShopName = (text: string) =>
  text
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/.*$/, '')
    .slice(0, LONGEST_NAME);

function useShopList(saved: string[]) {
  const [shops, setShops] = useState(saved);
  const [typed, setTyped] = useState('');

  const add = () => {
    const shop = cleanShopName(typed);
    setTyped('');
    const isListed = shops.some(other => other.toLowerCase() === shop.toLowerCase());
    if (!shop || isListed) {
      return shops;
    }

    const longer = [...shops, shop].slice(0, MOST_SHOPS);
    setShops(longer);
    return longer;
  };

  const remove = (shop: string) => setShops(shops.filter(other => other !== shop));
  return { shops, typed, setTyped, add, remove };
}

interface SearchPreferencesProps {
  settings: Settings;
  close: () => void;
}

function SearchPreferences({ settings, close }: SearchPreferencesProps) {
  const { submitChange } = useApp();
  const [budget, setBudget] = useState(settings.budget);
  const list = useShopList(settings.shops);

  const save = async () => {
    const shops = list.add();
    const changes = { budget: budget || null, shops };
    return submitChange('PATCH', '/api/settings', changes, 'Saved');
  };

  return (
    <Sheet title="Budget and shops" close={close} onDo={save}>
      <div className="w-1/2">
        <Field label={`Max price, ${settings.currency}`}>
          <NumberInput isPrice value={budget} onChange={setBudget} placeholder="No limit" />
        </Field>
      </div>
      <ShopList list={list} />
    </Sheet>
  );
}

function ShopList({ list }: { list: ReturnType<typeof useShopList> }) {
  const addOnEnter = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      list.add();
    }
  };

  return (
    <div className="grid gap-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Preferred shops">
            <Input
              value={list.typed}
              maxLength={LONGEST_NAME}
              autoComplete="off"
              autoCapitalize="none"
              placeholder="arket.com"
              onChange={event => list.setTyped(event.target.value)}
              onKeyDown={addOnEnter}
            />
          </Field>
        </div>
        <Button variant="outline" size="sm" onClick={() => list.add()}>
          Add
        </Button>
      </div>
      {list.shops.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {list.shops.map(shop => (
            <ShopChip key={shop} shop={shop} onRemove={() => list.remove(shop)} />
          ))}
        </div>
      )}
    </div>
  );
}

const ShopChip = ({ shop, onRemove }: { shop: string; onRemove: () => void }) => (
  <span className="inline-flex h-11 items-center rounded-md border pl-3 text-sm pointer-fine:h-9">
    {shop}
    <button
      type="button"
      className="-my-px grid h-11 w-11 place-items-center text-muted-foreground hover:text-foreground pointer-fine:size-9"
      aria-label={`Remove ${shop}`}
      onClick={onRemove}
    >
      <Icon name="close" size={14} />
    </button>
  </span>
);

export function FindsSection() {
  const { state } = useApp();
  const info = useFindsInfo();
  const search = useShopSearch();
  const [hasPreferences, setHasPreferences] = useState(false);
  const outcome = state.notices.find(notice => notice.key === 'deals');
  const canSearch = hasAbility(state, 'search');
  const finds = sortNewestFirst(state.deals.filter(deal => deal.state === 'new'));
  if (!canSearch && !finds.length) {
    return null;
  }

  return (
    <section aria-label="Suggestions" className="border-t pt-6">
      <h2 className="text-base font-medium">Suggestions</h2>
      <p className="text-sm text-muted-foreground">
        New clothes from shops, in your size, to go with what you own
      </p>
      {canSearch && (
        <div className="mt-4 mb-6 flex flex-wrap items-center gap-2">
          <SearchButton search={search} hasSearched={!!info?.last} />
          <Button variant="ghost" size="sm" onClick={() => setHasPreferences(true)}>
            <Icon name="sliders" size={16} />
            Budget and shops
          </Button>
        </div>
      )}
      {search.isSearching && (
        <div className="mb-5 bg-card p-4">
          <Spinner label="Searching shops. This takes a few minutes. You can leave this page." />
        </div>
      )}
      {outcome && !search.isSearching && (
        <div role="status" className="mb-5 text-sm">
          <p className="font-medium">{outcome.title}</p>
          <p className="text-muted-foreground">{outcome.body}</p>
        </div>
      )}
      {finds.length > 0 && (
        <MovingList className="grid gap-x-4 max-sm:divide-y max-sm:border-t sm:grid-cols-3 sm:gap-x-2 sm:gap-y-8 xl:grid-cols-4">
          {finds.map(deal => (
            <FindCard key={deal.id} deal={deal} />
          ))}
        </MovingList>
      )}
      {hasPreferences && (
        <SearchPreferences settings={state.settings} close={() => setHasPreferences(false)} />
      )}
    </section>
  );
}

function useShopSearch() {
  const { state, submitChange } = useApp();
  const [isAsked, setIsAsked] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const isSearching = isAsked || state.notices.some(notice => notice.key === 'deals:running');

  const start = async () => {
    setIsAsked(true);
    await submitChange('POST', '/api/deals/run');
    setIsAsked(false);
  };

  const stop = async () => {
    setIsStopping(true);
    await submitChange('POST', '/api/deals/stop');
    setIsStopping(false);
  };

  return { isSearching, isStopping, start, stop };
}

interface SearchButtonProps {
  search: ReturnType<typeof useShopSearch>;
  hasSearched: boolean;
}

const SearchButton = ({ search, hasSearched }: SearchButtonProps) =>
  search.isSearching ? (
    <Button variant="outline" size="sm" disabled={search.isStopping} onClick={search.stop}>
      <Icon name="close" size={16} />
      Stop
    </Button>
  ) : (
    <Button variant="outline" size="sm" onClick={search.start}>
      <Icon name="search" size={16} />
      {hasSearched ? 'Find more' : 'Find clothes'}
    </Button>
  );
