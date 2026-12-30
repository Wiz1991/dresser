import { useState } from 'react';
import type { Deal, Refusal, State } from '../../../../domain/types.ts';
import { ShopPicture } from '../../components/RemotePicture.tsx';

import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { removeFullStop } from '../../lib/drop-full-stop.ts';
import { usePrice } from '../../lib/price.ts';
import { getShopLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import { capitalise, hasAbility } from '../../lib/words.ts';
import { openProductTryOn } from '../try-on/try-ons.ts';

const REASONS: [Refusal, string][] = [
  ['style', 'Style'],
  ['colour', 'Colour'],
  ['fit', 'Fit'],
  ['price', 'Price'],
  ['have', 'Already own'],
];

export const canTryFindOn = (state: State, { image, item }: Deal) =>
  hasAbility(state, 'tryon') && !!image && !!item?.type;

export const openFindTryOn = ({ title, url, size, image, item, with: goesWith }: Deal) =>
  openProductTryOn({ ...item, name: title, url, size, photos: { shop: image } }, goesWith);

export function FindCard({ deal }: { deal: Deal }) {
  const { state, submitChange } = useApp();
  const [isAsking, setIsAsking] = useState(false);
  const link = getShopLink(deal.url);
  const address = `/api/deals/${deal.id}`;
  const save = () => submitChange('PATCH', address, { state: 'saved' }, 'Saved');
  const refuse = (refused?: Refusal) =>
    submitChange('PATCH', address, { state: 'hidden', refused }, 'Removed');

  return (
    <li className="flex min-w-0 flex-col gap-2.5 text-sm max-sm:py-3.5">
      <div className="flex flex-1 gap-3.5 sm:flex-col sm:gap-2">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          aria-hidden="true"
          className={`relative block h-34 w-28 shrink-0 bg-tile sm:aspect-[4/5] sm:h-auto sm:w-full ${isAsking ? 'opacity-40' : ''}`}
        >
          <ShopPicture id={deal.image} isTile />
        </a>
        {isAsking ? (
          <RefusalReasons onPick={refuse} close={() => setIsAsking(false)} />
        ) : (
          <FindFacts deal={deal} link={link} />
        )}
      </div>
      {!isAsking && (
        <div className="flex gap-1.5">
          {canTryFindOn(state, deal) && (
            <Button
              variant="outline"
              size="sm"
              className="px-3"
              aria-label={`Try on ${deal.title}`}
              title="Try on"
              onClick={() => openFindTryOn(deal)}
            >
              <Icon name="person" />
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            aria-label={`Save ${deal.title}`}
            onClick={save}
          >
            Save
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            aria-label={`Not this: ${deal.title}`}
            onClick={() => setIsAsking(true)}
          >
            Not this
          </Button>
        </div>
      )}
    </li>
  );
}

function FindFacts({ deal, link }: { deal: Deal; link?: string }) {
  const formatPrice = usePrice();
  const isPriceKnown = deal.priceConfirmed ?? deal.verified;

  return (
    <div className="min-w-0 flex-1">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="line-clamp-2 font-medium no-underline hover:underline"
      >
        {deal.title}
      </a>
      <p>
        {formatPrice(deal.price, deal.currency)}{' '}
        {deal.was !== undefined && deal.was > deal.price && (
          <s className="text-muted-foreground">
            <span className="sr-only">Before </span>
            {formatPrice(deal.was, deal.currency)}
          </s>
        )}{' '}
        <span className="text-muted-foreground">{deal.shop}</span>
      </p>
      {!isPriceKnown && <UnknownFact>Price not confirmed</UnknownFact>}
      {deal.size && deal.inStock ? (
        <p>{deal.size} in stock</p>
      ) : (
        <UnknownFact>Size not confirmed</UnknownFact>
      )}
      <p className="text-muted-foreground">
        {removeFullStop(capitalise(deal.reasons?.[0] ?? deal.why))}
      </p>
    </div>
  );
}

const UnknownFact = ({ children }: { children: string }) => (
  <p className="flex items-center gap-1.5 text-muted-foreground">
    <span
      aria-hidden="true"
      className="grid size-4 shrink-0 place-items-center rounded-full border border-current text-[11px]"
    >
      ?
    </span>
    {children}
  </p>
);

interface RefusalReasonsProps {
  onPick: (refused?: Refusal) => void;
  close: () => void;
}

const RefusalReasons = ({ onPick, close }: RefusalReasonsProps) => (
  <div
    role="group"
    aria-label="Why not?"
    className="min-w-0 flex-1"
    onKeyDown={event => event.key === 'Escape' && close()}
  >
    <p className="mb-2 font-medium">Why not?</p>
    <div className="flex flex-wrap gap-1.5">
      {REASONS.map(([reason, label], index) => (
        <Button
          key={reason}
          variant="outline"
          size="sm"
          autoFocus={index === 0}
          onClick={() => onPick(reason)}
        >
          {label}
        </Button>
      ))}
      <Button variant="outline" size="sm" onClick={() => onPick()}>
        Skip
      </Button>
    </div>
  </div>
);
