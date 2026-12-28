import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { usePrice } from '../../lib/price.ts';

export const PRODUCT_GRID = 'grid grid-cols-2 gap-x-2 gap-y-8 sm:grid-cols-3 xl:grid-cols-4';

interface WantedCardProps {
  title: string;
  picture: ReactNode;
  price?: ReactNode;
  isOn?: boolean;
  onOpen: () => void;
  children?: ReactNode;
}

export const WantedCard = ({
  title,
  picture,
  price,
  isOn = false,
  onOpen,
  children,
}: WantedCardProps) => (
  <li className="min-w-0 text-sm">
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onOpen}
      className="press-picture block w-full text-left"
    >
      <span
        className={cn(
          'relative block aspect-[4/5] overflow-hidden bg-tile',
          isOn && 'outline-2 outline-offset-1 outline-foreground',
        )}
      >
        {picture}
      </span>
      <span className="line-clamp-2 pt-2 [overflow-wrap:anywhere]">{title}</span>
      {price}
      <span className="block text-[13px] text-muted-foreground">{children}</span>
    </button>
  </li>
);

interface ShopPriceProps {
  price: number;
  before?: number;
  currency?: string;
}

export function ShopPrice({ price, before, currency }: ShopPriceProps) {
  const formatPrice = usePrice();

  return (
    <span className="block">
      {formatPrice(price, currency)}
      {before !== undefined && before > price && (
        <s className="ml-1.5 text-muted-foreground">
          <span className="sr-only">Before </span>
          {formatPrice(before, currency)}
        </s>
      )}
    </span>
  );
}
