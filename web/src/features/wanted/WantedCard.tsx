import type { ReactNode } from 'react';
import { MoreMenu } from '../../components/ui/dropdown-menu.tsx';

import { usePrice } from '../../lib/price.ts';
import { getShopLink } from '../../lib/shop-link.ts';

export const PRODUCT_GRID = 'grid grid-cols-2 gap-x-2 gap-y-8 sm:grid-cols-3 xl:grid-cols-4';

interface WantedCardProps {
  title: string;
  url?: string;
  isOwn?: boolean;
  picture: ReactNode;
  price?: ReactNode;
  children?: ReactNode;
  menu: ReactNode;
}

export function WantedCard({ title, url, isOwn, picture, price, children, menu }: WantedCardProps) {
  const link = isOwn ? url : url && getShopLink(url);
  const target = isOwn ? {} : { target: '_blank', rel: 'noopener noreferrer' };
  const box = 'relative block aspect-[4/5] overflow-hidden bg-tile';

  return (
    <li className="min-w-0 text-sm">
      {link ? (
        <a
          href={link}
          {...target}
          tabIndex={-1}
          aria-hidden="true"
          className={`${box} press-picture`}
        >
          {picture}
        </a>
      ) : (
        <span className={box}>{picture}</span>
      )}
      <div className="flex items-start gap-1 pt-2">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {link ? (
            <a href={link} {...target} className="hit line-clamp-2 no-underline hover:underline">
              {title}
            </a>
          ) : (
            <span className="line-clamp-2">{title}</span>
          )}
          {price}
          <div className="text-[13px] text-muted-foreground">{children}</div>
        </div>
        <MoreMenu
          label={`More for ${title}`}
          title="More"
          iconSize={18}
          className="-mt-2.5 -mr-2.5 pointer-fine:-mt-2"
        >
          {menu}
        </MoreMenu>
      </div>
    </li>
  );
}

interface ShopPriceProps {
  price: number;
  before?: number;
  currency?: string;
}

export function ShopPrice({ price, before, currency }: ShopPriceProps) {
  const formatPrice = usePrice();

  return (
    <p>
      {formatPrice(price, currency)}
      {before !== undefined && before > price && (
        <s className="ml-1.5 text-muted-foreground">
          <span className="sr-only">Before </span>
          {formatPrice(before, currency)}
        </s>
      )}
    </p>
  );
}
