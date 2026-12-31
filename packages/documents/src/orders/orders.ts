import type { Item } from '@komoda/domain/types.ts';
import { findColour } from '@komoda/domain/words/colour-words.ts';
import { parseGarmentWords } from '@komoda/domain/words/garment-words.ts';
import { findType } from '@komoda/domain/words/kind-words.ts';
import { findPrices } from '@komoda/domain/words/price-words.ts';
import { cleanSize, findSize } from '@komoda/domain/words/size-words.ts';
import { type CheerioAPI, load } from 'cheerio';
import { cleanColourName } from '../product-pages/names.ts';
import { getCodeFromUrl } from '../product-pages/product-address.ts';
import { findShopByName, getShopByUrl } from '../product-pages/shops.ts';
import { parseJsonLd, parseMicrodata } from '../product-pages/structured-data.ts';
import { isWearable, type OrderShop, toComparableText } from './clean-lines.ts';
import { getMessageText } from './order-email.ts';
import { fromLayout } from './order-layout.ts';
import { findOrderNumber } from './order-number.ts';
import { collapseWhitespace, fromText } from './order-text.ts';
import type { Line, Message, Order, OrderKind } from './order-types.ts';
import { getMessageKind, isAdvert } from './order-words.ts';

type Node = Record<string, any>;

const listOf = (value: any): any[] => {
  if (value === null || value === undefined) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
};

function getText(value: any): string | undefined {
  if (typeof value === 'string') {
    return value.replace(/\s+/g, ' ').trim() || undefined;
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return getText(value[0]);
  }

  return value && typeof value === 'object'
    ? getText(value.name ?? value.value ?? value.url ?? value['@value'])
    : undefined;
}

const isA = (node: Node, type: RegExp) =>
  listOf(node['@type']).some(name => type.test(String(name)));

function fromData($: CheerioAPI, message: Message): Partial<Order> | null {
  const nodes: Node[] = [...parseJsonLd($), ...parseMicrodata($)];
  const orders = nodes.filter(node => isA(node, /(?:^|\/)(?:Order|Invoice)$/i));

  for (const node of nodes) {
    if (isA(node, /ParcelDelivery/i)) {
      orders.push({ ...listOf(node.partOfOrder)[0], '@type': 'Order', shipped: node.itemShipped });
    }
  }

  if (!orders.length) {
    return null;
  }

  const [first] = orders;
  const status = String(first.orderStatus ?? '');
  const at = Date.parse(getText(first.orderDate) ?? '');

  return {
    lines: orders
      .flatMap(getOffers)
      .map(getLine)
      .filter(line => line !== null),
    id: getText(first.orderNumber ?? first.confirmationNumber),
    ...(at > 0 && at <= message.date + 864e5 && { at }),
    ...(/Cancel/i.test(status) && { kind: 'cancel' as const }),
    ...(/Return/i.test(status) && { kind: 'return' as const }),
  };
}

const getOffers = (order: Node): Node[] => [
  ...listOf(order.acceptedOffer),
  ...listOf(order.orderedItem),
  ...listOf(order.shipped).map(product => ({ itemOffered: product })),
];

function getLine(offer: Node): Line | null {
  const product = listOf(offer.itemOffered ?? offer.orderedItem)[0] ?? offer;
  const name = getText(product.name);
  if (!name) {
    return null;
  }

  const brand = getText(product.brand);
  const colour = getText(product.color) ?? findColour(name);
  const size =
    getText(offer.size ?? product.size) ?? getSizeAmongProperties(product) ?? findSize(name);
  const code = getText(product.sku ?? product.productID ?? product.mpn);
  const image = getText(product.image?.url ?? product.image?.contentUrl ?? product.image);
  const url = getText(product.url);
  const count = parseInt(getText(offer.eligibleQuantity ?? offer.orderQuantity) ?? '1') || 1;

  return {
    name,
    qty: Math.min(20, count),
    ...(brand && { brand }),
    ...(colour && { colour: cleanColourName(colour) }),
    ...(size && { size: cleanSize(size) }),
    ...getPrice(offer),
    ...(code && { code: code.slice(0, 40) }),
    ...(image && { image }),
    ...(url && { url }),
  };
}

const getSizeAmongProperties = (product: Node) =>
  listOf(product.additionalProperty)
    .map(property => [getText(property?.name) ?? '', getText(property?.value) ?? ''])
    .find(([name]) => /size|größe|taille/i.test(name))?.[1];

function getPrice(offer: Node): Pick<Line, 'price' | 'currency'> {
  const details = listOf(offer.priceSpecification)[0];
  const currency = getText(offer.priceCurrency ?? details?.priceCurrency);
  const amount = getText(offer.price ?? details?.price);
  const money = findPrices(`${currency ?? ''} ${amount ?? ''}`)[0];
  const asNumber = Number(amount?.replace(',', '.'));
  const price = asNumber > 0 ? asNumber : money?.price;

  return {
    ...(price !== undefined && { price }),
    currency: currency ?? money?.currency,
  };
}

export function readOrder(message: Message): Order {
  const text = (
    message.html ? getMessageText(message.html) : collapseWhitespace(message.text)
  ).slice(0, 40_000);
  const start = text.slice(0, 700);
  const host = getShopHost(message, text);
  const shop = getShopFrom(message, host, start);
  const data = message.html ? fromData(load(message.html), message) : null;
  const kind = getKindFrom(message.subject, start, data);

  const found = kind === 'other' ? [] : getLinesIn(message, text, data);
  const lines = isWearable(found, shop);
  const hasPrices = findPrices(text).some(money => money.price > 2);
  const isUnclear = (line: Line) =>
    !findType(line.name) || (!line.size && line.price === undefined);

  return {
    shop: shop.name,
    own: shop.own,
    ...(host && { host }),
    id:
      data?.id?.toUpperCase() ??
      findOrderNumber(message.subject) ??
      findOrderNumber(text) ??
      getShortOrderNumber(`${message.subject}\n${start}`),
    at: data?.at ?? message.date,
    kind,
    lines,
    how: data?.lines?.length ? 'data' : 'layout',
    thin:
      kind !== 'other' &&
      (!found.length || lines.some(isUnclear)) &&
      (hasPrices || kind !== 'order'),
  };
}

const getShortOrderNumber = (text: string) =>
  /(?:order|bestellung|commande|pedido) (?:no\.? )?#([A-Z]{0,4}\d{3,6})\b/i
    .exec(text)?.[1]
    .toUpperCase();

function getShopHost(message: Message, text: string) {
  const sender = message.from.split('@').at(-1) ?? '';
  const forwarded =
    /(?:^|\n)\s*\*?(?:From|Von|De|Da|Van)\s*:?\*?\s*[^\n]*?@([\w.-]+\.\w+)/i.exec(text)?.[1] ?? '';

  return [sender, forwarded].find(host => host && getShopByUrl(host).known) || sender;
}

function getShopFrom(message: Message, host: string, start: string): OrderShop {
  const byHost = getShopByUrl(host);
  const named = findShopByName(`${message.subject}\n${start}`);
  if (named && !byHost.known) {
    return { name: named.name, own: named.own };
  }

  const sender = message.name
    ?.replace(/\s+(?:order|orders|customer|shop|store|team|uk|gmbh|ltd)\b.*$/i, '')
    .trim();
  const isSameName = !!sender && toComparableText(sender) === toComparableText(byHost.name);

  return {
    name: !byHost.known && isSameName ? sender : byHost.name,
    own: byHost.own,
  };
}

function getKindFrom(subject: string, start: string, data: Partial<Order> | null): OrderKind {
  if (data?.kind) {
    return data.kind;
  }

  const bySubject = getMessageKind(subject);
  const byStart = getMessageKind(start.split('\n').slice(0, 6).join(' '));

  if (bySubject === 'order') {
    const isBack = byStart === 'return' || byStart === 'cancel';
    const isReturnPolicy = /30 (?:days|tage|jours)/i.test(start);
    return isBack && !isReturnPolicy ? byStart : 'order';
  }

  if (bySubject !== 'other') {
    return bySubject;
  }

  const kind = isAdvert(subject) ? 'other' : byStart;
  return data && kind === 'other' ? 'order' : kind;
}

function getLinesIn(message: Message, text: string, data: Partial<Order> | null): Line[] {
  const layout = message.html ? fromLayout(message.html) : [];

  if (data?.lines?.length) {
    return data.lines.map(line => withLayout(line, layout));
  }

  return layout.length ? layout : fromText(text);
}

function withLayout(line: Line, layout: Line[]): Line {
  const same = layout.find(
    other =>
      toComparableText(other.name) === toComparableText(line.name) ||
      (!!line.code && line.code === other.code),
  );

  const stated = Object.entries(line).filter(([, value]) => value !== undefined);
  return { ...same, ...(Object.fromEntries(stated) as unknown as Line) };
}

export function toItem(
  line: Line,
  order: { shop: string; at?: number; currency: string; from: 'order' | 'receipt' },
): { item: Partial<Item>; unsure: string[] } {
  const src: NonNullable<Item['src']> = {};

  const item: Partial<Item> = {
    ...parseGarmentWords(line.name, line.colour),
    name: line.name,
    ...(line.brand && { brand: line.brand }),
    ...(line.size && { size: line.size }),
    ...(line.price !== undefined && {
      price: line.price,
      currency: line.currency ?? order.currency,
    }),
    ...(line.code && { code: line.code }),
    ...(order.shop && { store: order.shop }),
    ...(line.url && getCodeFromUrl(line.url) && { url: line.url }),
    ...(order.at && { bought: order.at }),
    src,
  };

  for (const key of ['name', 'brand', 'size', 'price', 'code'] as const) {
    if (item[key] !== undefined) {
      src[key] = order.from;
    }
  }

  if (line.colour) {
    src.colour = order.from;
  } else if (item.colour) {
    src.colour = 'guess';
  }

  if (item.type) {
    src.type = 'guess';
  }

  const unsure = [
    ...(!item.type ? ['type'] : []),
    ...(!item.size && item.type !== 'bag' ? ['size'] : []),
    ...(!item.colour ? ['colour'] : []),
  ];

  return { item, unsure };
}
