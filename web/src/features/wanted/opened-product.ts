import type { Deal, Item, State, WatchedProduct } from '../../../../domain/types.ts';
import { getHost } from '../add/get-host.ts';

export interface OpenedProduct {
  url: string;
  watchId?: string;
  dealId?: string;
}

export interface ShopProduct {
  url: string;
  name: string;
  shop: string;
  image?: string;
  price?: number;
  before?: number;
  currency?: string;
  size?: string;
  item?: Partial<Item>;
}

let keptOpened: OpenedProduct | null = null;

export const getKeptOpened = () => keptOpened;

export function keepOpened(opened: OpenedProduct | null) {
  keptOpened = opened;
}

export const findWatch = ({ watches }: State, { watchId }: OpenedProduct) =>
  watches.find(({ id }) => id === watchId);

export const findSavedDeal = ({ deals }: State, { dealId }: OpenedProduct) =>
  deals.find(({ id, state }) => id === dealId && state === 'saved');

function describeWatch(watch: WatchedProduct): ShopProduct {
  const { url, title, image, price, prices, currency, size, item } = watch;
  const before = prices?.[0]?.price;
  return { url, shop: getHost(url), name: title, image, price, before, currency, size, item };
}

function describeDeal(deal: Deal): ShopProduct {
  const { url, shop, title, image, currency, size, item } = deal;
  const known = deal.verified && { price: deal.price, before: deal.was };
  return { url, shop, name: title, image, currency, size, item, ...known };
}

export function describeOpened(state: State, opened: OpenedProduct): ShopProduct {
  const watch = findWatch(state, opened);
  if (watch) {
    return describeWatch(watch);
  }

  const deal = findSavedDeal(state, opened);
  if (deal) {
    return describeDeal(deal);
  }

  const shop = getHost(opened.url);
  return { url: opened.url, shop, name: shop };
}
