import { useState } from 'react';
import type { Watch, WatchedProduct } from '../../../../domain/types.ts';
import { ShopPicture } from '../../components/RemotePicture.tsx';
import { NumberInput } from '../../components/TextInput.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { usePrice } from '../../lib/price.ts';
import { useApp } from '../../lib/store.tsx';
import { capitalise, formatFullDate } from '../../lib/words.ts';
import { findProductTryOn } from '../try-on/try-ons.ts';
import { ShopPrice, WantedCard } from './WantedCard.tsx';

const MOST_PRICES = 5;

interface PriceAlertSheetProps {
  watch: Watch;
  close: () => void;
}

export function PriceAlertSheet({ watch, close }: PriceAlertSheetProps) {
  const { state, submitChange } = useApp();
  const [size, setSize] = useState(watch.size ?? '');
  const [target, setTarget] = useState(watch.target);

  const save = () =>
    submitChange(
      'PATCH',
      `/api/watches/${watch.id}`,
      { size: size.trim() || null, target: target ?? null },
      'Saved',
    );

  return (
    <Sheet title="Price alert" close={close} onDo={save}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Size">
          <Input
            value={size}
            maxLength={40}
            autoComplete="off"
            placeholder="Any"
            onChange={event => setSize(event.target.value)}
          />
        </Field>
        <Field label={`Below, ${watch.currency ?? state.settings.currency}`}>
          <NumberInput isPrice value={target} onChange={setTarget} placeholder="Any drop" />
        </Field>
      </div>
      <PastPrices watch={watch} />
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

export function describeAlert(watch: Watch, formatPrice: ReturnType<typeof usePrice>) {
  return watch.target === undefined
    ? 'on any drop'
    : `below ${formatPrice(watch.target, watch.currency)}`;
}

export function describeSize({ size, inStock }: Watch) {
  if (!size || inStock === undefined) {
    return size;
  }

  return `${size} ${inStock ? 'in stock' : 'sold out'}`;
}

interface WatchCardProps {
  watch: WatchedProduct;
  isOn: boolean;
  onOpen: () => void;
}

export function WatchCard({ watch, isOn, onOpen }: WatchCardProps) {
  const { state } = useApp();
  const formatPrice = usePrice();
  const triedOn = findProductTryOn(state, watch.url);
  const alert = watch.target !== undefined && `alert ${describeAlert(watch, formatPrice)}`;

  return (
    <WantedCard
      title={watch.title}
      isOn={isOn}
      onOpen={onOpen}
      picture={
        triedOn ? (
          <ShopPicture id={triedOn.media} alt="On you, made by AI" />
        ) : (
          <ShopPicture id={watch.image} isTile />
        )
      }
      price={<WatchPrice watch={watch} />}
    >
      <span className="block">
        {capitalise([describeSize(watch), alert].filter(Boolean).join(', '))}
      </span>
      <WatchStatus watch={watch} />
    </WantedCard>
  );
}

export function WatchStatus({ watch }: { watch: Watch }) {
  if (isBroken(watch) || watch.error) {
    return (
      <span className="block text-destructive">
        {isBroken(watch) ? 'Couldn’t read the price' : 'Not checked today'}
      </span>
    );
  }

  return watch.state === 'off' && <span className="block">Paused</span>;
}

function WatchPrice({ watch }: { watch: Watch }) {
  if (watch.price !== undefined) {
    return (
      <ShopPrice price={watch.price} before={watch.prices?.[0]?.price} currency={watch.currency} />
    );
  }

  return !watch.error && watch.state === 'on' && <Spinner label="Reading" />;
}
