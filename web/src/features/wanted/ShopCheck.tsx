import { useMemo, useState } from 'react';
import { createItem } from '../../../../domain/clothes/item-from.ts';
import { getSlot, TYPES } from '../../../../domain/clothes/kinds.ts';
import { getKindName } from '../../../../domain/clothes/names.ts';
import { buildOutfits } from '../../../../domain/outfits/build-outfits.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { getOutfitContext } from '../../../../domain/planning/weather.ts';
import { isSameColour } from '../../../../domain/stylist/tones.ts';
import {
  type GarmentFit,
  type GarmentType,
  type Item,
  type ShopPage,
  type State,
} from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { ShopPicture } from '../../components/RemotePicture.tsx';
import { SectionHeading } from '../../components/SectionHeading.tsx';

import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { SegmentedControl } from '../../components/ui/SegmentedControl.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { usePrice } from '../../lib/price.ts';
import { navigate } from '../../lib/route.ts';
import { getShopLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import { hasAbility } from '../../lib/words.ts';
import { openProductTryOn } from '../try-on/try-ons.ts';
import { CheckForm } from './CheckForm.tsx';
import { CheckResult } from './CheckResult.tsx';
import { type CheckedPage, deleteDraft } from './check-draft.ts';
import { judgeSizes } from './judge-sizes.ts';
import { useShopCheck } from './use-shop-check.ts';

const USUAL_COLOURS: Partial<Record<GarmentType, string>> = {
  jeans: '#2b3f66',
  shirt: '#dfe5ee',
  dress: '#3a3c42',
  chinos: '#b7a27f',
  trousers: '#4a4d55',
  coat: '#3b3d42',
};

const PLAIN_COLOUR = '#5f6f86';
const SMART_FORMALITY = 3.6;
const MOST_MATCHES = 5;

interface Product {
  type: GarmentType;
  name: string;
  size: string;
  fit?: GarmentFit;
  about?: Partial<Item>;
}

const createProductItem = ({ type, name, size, fit, about }: Product): Item =>
  createItem({
    hex: USUAL_COLOURS[type] ?? PLAIN_COLOUR,
    texture: TYPES[type].slot === 'bottom' ? 'twill' : 'jersey',
    ...about,
    type,
    name: name || `The ${getKindName({ type })}`,
    size,
    fit,
    id: 'check',
  });

function listGoesWith(state: State, item: Item): Item[] {
  const own = state.items.filter(other => !other.home && !other.sport && other.status !== 'away');
  const formality = item.f ?? TYPES[item.type].f;
  const style = formality >= SMART_FORMALITY ? 'smart' : 'casual';
  const part = getSlot(item);
  const temp = part === 'outer' || part === 'mid' ? 9 : 17;

  const best = buildOutfits(
    [...own, item],
    { ...getOutfitContext(state, style), temp, rain: false },
    { lock: { [part]: item }, n: 3 },
  );

  return [...new Set(best.flatMap(({ o: outfit }) => getPieces(outfit)))]
    .filter(other => other.id !== item.id && getSlot(other) !== 'extra')
    .slice(0, MOST_MATCHES);
}

interface ProductCardProps {
  product: Item;
  canTryOn: boolean;
  page: CheckedPage;
  name: string;
  url: string;
  size?: string;
}

function ProductCard({ product, canTryOn, page, name, url, size }: ProductCardProps) {
  const { submitChange } = useApp();
  const [isAdding, setIsAdding] = useState(false);
  const { about } = page;
  const watchPrice = () =>
    submitChange('POST', '/api/watches', { url, ...(size && { size }) }, 'Added');

  const addBought = async () => {
    setIsAdding(true);

    if (await submitChange('POST', '/api/lookup', { text: url }, 'Bought')) {
      deleteDraft();
      navigate('add');
    }

    setIsAdding(false);
  };

  return (
    <div className="flex gap-4">
      {about && (
        <span className="block h-32 w-24 shrink-0 overflow-hidden bg-tile">
          <ShopPicture id={about.image} />
        </span>
      )}
      <div className="grid min-w-0 flex-1 content-start gap-3">
        {about && <ProductFacts about={about} name={name} url={url} />}
        <div className="flex flex-wrap gap-2">
          {canTryOn && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openProductTryOn({ ...product, url, photos: { shop: about?.image } })}
            >
              <Icon name="person" />
              Try on
            </Button>
          )}
          {about && (
            <Button variant="outline" size="sm" onClick={watchPrice}>
              Price alert
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={isAdding} onClick={addBought}>
            {isAdding ? <Spinner label="Adding" /> : 'Bought it'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function ProductFacts({ about, name, url }: { about: ShopPage; name: string; url: string }) {
  const formatPrice = usePrice();
  const link = getShopLink(url);

  return (
    <div className="text-sm">
      {link ? (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="hit line-clamp-2 no-underline hover:underline"
        >
          {name}
        </a>
      ) : (
        name
      )}
      <p className="text-[13px] text-muted-foreground">
        {[about.shop, about.item.colour].filter(Boolean).join(', ')}
      </p>
      {about.price !== undefined && (
        <p className="mt-1">{formatPrice(about.price, about.currency)}</p>
      )}
    </div>
  );
}

const MOST_ALIKE = 5;

function ProductMatches({ product }: { product: Item }) {
  const { state } = useApp();
  const { items } = state;
  const { type, hex } = product;

  const alike = useMemo(
    () =>
      items.filter(item => item.type === type && isSameColour(item.hex, hex)).slice(0, MOST_ALIKE),
    [items, type, hex],
  );

  const goesWith = useMemo(() => listGoesWith(state, product), [items, type, hex]);

  return (
    <>
      <OwnedRow title="You own" items={alike} />
      <OwnedRow title="Goes with" items={goesWith} />
    </>
  );
}

function OwnedRow({ title, items }: { title: string; items: Item[] }) {
  if (!items.length) {
    return null;
  }

  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <ul className="grid max-w-md grid-cols-5 gap-2" aria-label={title}>
        {items.map(item => (
          <li key={item.id}>
            <a
              href={getGarmentLink(item)}
              title={item.name}
              aria-label={item.name}
              className="relative block aspect-[4/5] bg-tile"
            >
              <GarmentPicture item={item} width={240} alt="" isTile />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ShopCheck() {
  const { state } = useApp();
  const check = useShopCheck();
  const { draft, page } = check;
  const verdict = judgeSizes(draft, state);
  const selected = verdict?.selected;
  const name = page ? draft.name.trim() : '';
  const type = page?.type ?? page?.about?.item.type ?? draft.type;
  const isTypeKnown = check.isTypeKnown || !!page?.about?.item.type;
  const canTryOn = hasAbility(state, 'tryon') && !!page?.about?.image && isTypeKnown;

  const product = useMemo(
    () =>
      createProductItem({
        type,
        name,
        size: selected?.size ?? '',
        fit: selected?.fit,
        about: page?.about?.item,
      }),
    [type, name, selected?.size, selected?.fit, page?.about],
  );

  return (
    <section aria-label="Check" className="scroll-mt-20">
      <SectionHeading title="Check">
        <SegmentedControl
          label="What to check"
          value={draft.mode === 'link' ? 'link' : 'chart'}
          onChange={mode => check.change({ mode })}
          options={[
            ['link', 'Shop link'],
            ['chart', 'Size chart'],
          ]}
        />
      </SectionHeading>
      <div className="grid gap-6">
        <CheckForm check={check} />
        {page && (
          <ProductCard
            product={product}
            canTryOn={canTryOn}
            page={page}
            name={name}
            url={check.url}
            size={selected?.size}
          />
        )}
        <div ref={check.resultRef} className="grid gap-6 empty:hidden" aria-live="polite">
          {verdict && <CheckResult check={check} verdict={verdict} product={product} name={name} />}
        </div>
        {page?.about?.item.hex && check.isTypeKnown && <ProductMatches product={product} />}
      </div>
    </section>
  );
}
