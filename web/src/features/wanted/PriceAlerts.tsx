import { useState } from 'react';
import type { Watch, WatchedProduct } from '../../../../domain/types.ts';
import { ShopPicture } from '../../components/RemotePicture.tsx';
import { NumberInput } from '../../components/TextInput.tsx';
import { DropdownMenuItem } from '../../components/ui/dropdown-menu.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { usePrice } from '../../lib/price.ts';
import { completeLink, looksLikeLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import { capitalise, formatFullDate, hasAbility } from '../../lib/words.ts';
import { findProductTryOn, openProductTryOn } from '../try-on/try-ons.ts';
import { ShopPrice, WantedCard } from './WantedCard.tsx';

const MOST_PRICES = 5;

interface PriceAlertSheetProps {
  watch?: Watch;
  close: () => void;
}

function usePriceAlertForm({ watch, close }: PriceAlertSheetProps) {
  const { submitChange } = useApp();
  const [url, setUrl] = useState('');
  const [size, setSize] = useState(watch?.size ?? '');
  const [target, setTarget] = useState(watch?.target);

  const sendNew = () =>
    submitChange(
      'POST',
      '/api/watches',
      {
        url: completeLink(url),
        ...(size.trim() && { size: size.trim() }),
        ...(target && { target }),
      },
      'Added',
    );

  const sendChange = (id: string) =>
    submitChange(
      'PATCH',
      `/api/watches/${id}`,
      { size: size.trim() || null, target: target ?? null },
      'Saved',
    );

  const save = async () => {
    if (!watch && !looksLikeLink(url)) {
      throw new Error('Paste a product link');
    }

    return watch ? sendChange(watch.id) : sendNew();
  };

  return { url, setUrl, size, setSize, target, setTarget, save };
}

export function PriceAlertSheet({ watch, close }: PriceAlertSheetProps) {
  const { state } = useApp();
  const form = usePriceAlertForm({ watch, close });

  return (
    <Sheet title={watch ? 'Edit price alert' : 'Add price alert'} close={close} onDo={form.save}>
      {watch ? (
        <p className="text-sm">{watch.title}</p>
      ) : (
        <Field label="Product link">
          <Input
            inputMode="url"
            autoComplete="off"
            autoFocus
            placeholder="https://shop.com/product"
            maxLength={2000}
            value={form.url}
            onChange={event => form.setUrl(event.target.value)}
          />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Size">
          <Input
            value={form.size}
            maxLength={40}
            autoComplete="off"
            placeholder="Any"
            onChange={event => form.setSize(event.target.value)}
          />
        </Field>
        <Field label={`Below, ${watch?.currency ?? state.settings.currency}`}>
          <NumberInput
            isPrice
            value={form.target}
            onChange={form.setTarget}
            placeholder="Any drop"
          />
        </Field>
      </div>
      {watch && <PastPrices watch={watch} />}
    </Sheet>
  );
}

function PastPrices({ watch }: { watch: Watch }) {
  const formatPrice = usePrice();
  const past = [...(watch.prices ?? [])].reverse().slice(0, MOST_PRICES);
  if (past.length < 2) {
    return null;
  }

  return (
    <dl className="divide-y border-y text-sm">
      {past.map(({ at, price }) => (
        <div key={at} className="flex justify-between py-2">
          <dt className="text-muted-foreground">{formatFullDate(at)}</dt>
          <dd>{formatPrice(price, watch.currency)}</dd>
        </div>
      ))}
    </dl>
  );
}

export const isBroken = (watch: Watch) => watch.state === 'broken';

export function WatchCard({ watch, onEdit }: { watch: WatchedProduct; onEdit: () => void }) {
  const { state, submitChange } = useApp();
  const address = `/api/watches/${watch.id}`;
  const canTryOn = hasAbility(state, 'tryon') && watch.image && watch.item?.type;
  const triedOn = findProductTryOn(state, watch.url);

  const tryOn = () =>
    openProductTryOn({
      ...watch.item,
      name: watch.title,
      url: watch.url,
      size: watch.size,
      photos: { shop: watch.image },
    });

  return (
    <WantedCard
      title={watch.title}
      url={watch.url}
      picture={
        triedOn ? (
          <ShopPicture id={triedOn.media} alt="On you, made by AI" />
        ) : (
          <ShopPicture id={watch.image} isTile />
        )
      }
      price={<WatchPrice watch={watch} />}
      menu={
        <>
          {isBroken(watch) && (
            <DropdownMenuItem
              onClick={() => submitChange('PATCH', address, { state: 'on' }, 'Reading')}
            >
              Try again
            </DropdownMenuItem>
          )}
          {canTryOn && <DropdownMenuItem onClick={tryOn}>Try on</DropdownMenuItem>}
          <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
          <DropdownMenuItem
            isDestructive
            onClick={() => submitChange('DELETE', address, undefined, 'Deleted')}
          >
            Delete
          </DropdownMenuItem>
        </>
      }
    >
      <WatchFacts watch={watch} />
      <WatchStatus watch={watch} />
    </WantedCard>
  );
}

function describeSize({ size, inStock }: Watch) {
  if (!size || inStock === undefined) {
    return size;
  }

  return `${size} ${inStock ? 'in stock' : 'sold out'}`;
}

function WatchFacts({ watch }: { watch: Watch }) {
  const formatPrice = usePrice();

  const alert =
    watch.target === undefined
      ? 'price alert'
      : `alert below ${formatPrice(watch.target, watch.currency)}`;

  return <p>{capitalise([describeSize(watch), alert].filter(Boolean).join(', '))}</p>;
}

function WatchStatus({ watch }: { watch: Watch }) {
  if (isBroken(watch) || watch.error) {
    return (
      <p className="text-destructive">
        {isBroken(watch) ? 'Price not readable' : 'Not read today'}
      </p>
    );
  }

  return watch.state === 'off' && <p>Paused</p>;
}

function WatchPrice({ watch }: { watch: Watch }) {
  if (watch.price !== undefined) {
    return (
      <ShopPrice price={watch.price} before={watch.prices?.[0]?.price} currency={watch.currency} />
    );
  }

  return !watch.error && watch.state === 'on' && <Spinner label="Reading" />;
}
