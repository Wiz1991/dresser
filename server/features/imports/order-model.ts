import { load } from 'cheerio';
import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { askAI } from '../../ai/ask.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { runInChildProcess } from '../../jobs/child-process.ts';
import { isNotClothing } from '../wardrobe/kind-words.ts';
import { findPrices } from '../wardrobe/price-words.ts';
import { cleanSize } from '../wardrobe/size-words.ts';
import { cleanOrder, type OrderShop, toComparableText } from './clean-lines.ts';
import { parseDate } from './order-number.ts';
import type { Line, Message, Order, OrderKind } from './order-types.ts';
import { cleanColourName } from './product/names.ts';
import { getPageText } from './product/page-text.ts';
import { isPictureUrl } from './product/shop-pictures.ts';
import { findShopByName } from './product/shops.ts';

const LONGEST_TEXT = 40_000;

const Answer = z.object({
  kind: z.enum(['order', 'return', 'cancel', 'other']),
  shop: z.string().max(60).nullable(),
  orderId: z.string().max(40).nullable(),
  date: z.string().max(20).nullable(),
  lines: z
    .array(
      z.object({
        name: z.string().max(200),
        brand: z.string().max(60).nullable(),
        colour: z.string().max(60).nullable(),
        size: z.string().max(20).nullable(),
        price: z.number().nullable(),
        currency: z.string().max(3).nullable(),
        code: z.string().max(40).nullable(),
        quantity: z.number().nullable(),
        wearable: z.boolean(),
        picture: z.number().nullable(),
      }),
    )
    .max(40),
});

const HOW = `List what was bought. One line per product, in the order written. name: as written, without the size. price: the price paid for one piece, a number exactly as written. date: the purchase date as YYYY-MM-DD. quantity: how many. wearable: true for clothes, shoes, bags, belts, hats, scarves and gloves; false for everything else such as socks, tights and underwear, delivery, gift cards, cosmetics, jewellery and home goods. picture: the number in the [picture N] mark that belongs to the product. Leave out products that are only advertised. kind: return for a return or refund, cancel for a cancellation, other when nothing was bought.`;
export type Said = z.infer<typeof Answer>;
type SaidLine = Said['lines'][number];

const isToWear = (line: SaidLine) => line.wearable && !isNotClothing(line.name);
const getQuantity = (line: SaidLine) => Math.max(1, Math.min(20, Math.round(line.quantity ?? 1)));

export function checkAnswer(
  said: Said,
  text: string,
  shop: OrderShop,
  pictures: string[] = [],
): Line[] {
  const squashed = toComparableText(text);
  const isInText = (words: string) => squashed.includes(toComparableText(words));
  const inText = (words: string | null) => (words && isInText(words) ? words : undefined);

  const hasName = (name: string) =>
    isInText(name) ||
    name
      .split(/\s+/)
      .filter(word => word.length > 2)
      .every(isInText);

  const amounts = new Set([
    ...findPrices(text).map(money => money.price),
    ...[...text.matchAll(/\d+(?:[.,]\d{1,2})?/g)].map(([number]) => +number.replace(',', '.')),
  ]);

  return said.lines
    .filter(line => isToWear(line) && hasName(line.name))
    .map(line => {
      const brand = inText(line.brand);
      const colour = inText(line.colour);
      const size = inText(line.size);
      const code = inText(line.code);
      const picture = line.picture ? pictures[line.picture - 1] : undefined;

      const known: Line = {
        name: line.name,
        qty: getQuantity(line),
        ...(brand && { brand }),
        ...(colour && { colour: cleanColourName(colour) }),
        ...(size && { size: cleanSize(size) }),
        ...(line.price &&
          amounts.has(line.price) && {
            price: line.price,
            ...(line.currency && { currency: line.currency }),
          }),
        ...(code && { code }),
        ...(picture && { image: picture }),
      };

      return cleanOrder(known, shop);
    });
}

export function toModelText(message: Message): { text: string; pics: string[] } {
  if (!message.html) {
    return { text: message.text, pics: [] };
  }

  const pics: string[] = [];
  const $ = load(message.html);

  $('img').each((_, picture) => {
    const address = ($(picture).attr('src') ?? '').replaceAll('&amp;', '&');

    if (address.startsWith('cid:') || isPictureUrl(address)) {
      pics.push(address);
      const description = $(picture).attr('alt') ?? '';
      $(picture).replaceWith(`\n[picture ${pics.length}] ${description}\n`);
    }
  });

  return { text: getMessageText($.html()), pics };
}

export const getMessageText = (html: string) =>
  getPageText(html.replace(/<\/?(?:header|footer|nav)\b[^>]*>/gi, '<div>'), LONGEST_TEXT);

export async function parseOrder(context: AppContext, message: Message): Promise<Order> {
  const order = await runInChildProcess('order', message);
  if (order.kind === 'other' || !order.thin || !hasAI(context)) {
    return order;
  }

  const { text, pics } = await runInChildProcess('letter', message);

  try {
    const said = await askAI(context, {
      what: 'mail',
      job: 'words',
      system: `Read an email from a shop. ${HOW}`,
      text: `Subject: ${quoteUntrustedText('subject', message.subject)}\n${quoteUntrustedText('email', text)}`,
      schema: Answer,
    });

    const shop = { name: order.shop, own: order.own };
    const lines = checkAnswer(said, `${message.subject}\n${text}`, shop, pics);
    const isIdInText =
      said.orderId &&
      toComparableText(text + message.subject).includes(toComparableText(said.orderId));

    return {
      ...order,
      kind: getKindWith(order, said.kind),
      id: isIdInText ? said.orderId!.toUpperCase() : order.id,
      lines: lines.length >= order.lines.length ? lines : order.lines,
      how: 'ai',
      thin: false,
    };
  } catch (error) {
    if (error instanceof AppError && error.code !== 'ai_down') {
      return order;
    }

    throw error;
  }
}

function getKindWith(order: Order, said: OrderKind): OrderKind {
  if (order.kind !== 'order') {
    return order.kind;
  }

  return said === 'other' && order.lines.length ? 'order' : said;
}

export async function askReceipt(
  context: AppContext,
  receipt: { images?: Buffer[]; pdfs?: Buffer[]; text?: string },
): Promise<{ said: Said; lines: Line[]; at?: number }> {
  const { text, images, pdfs } = receipt;

  const said = await askAI(context, {
    what: 'receipt',
    job: text ? 'words' : undefined,
    system: `Read a till receipt, invoice or order. Till names are often cut short: write name as printed when it cannot be made out, but expand obvious short forms ("OXF SHIRT" is "Oxford shirt"). ${HOW}`,
    text: text ? quoteUntrustedText('receipt', text.slice(0, LONGEST_TEXT)) : 'Read the receipt.',
    images,
    pdfs,
    schema: Answer,
  });

  const shop = getShopSaid(said.shop);
  const lines = text
    ? checkAnswer(said, text, shop)
    : said.lines.filter(isToWear).map(line => cleanOrder(toOrderLine(line), shop));

  return { said, lines, at: said.date ? parseDate(said.date) : undefined };
}

function getShopSaid(name: string | null): OrderShop {
  const known = name ? findShopByName(name) : undefined;
  return known ? { name: known.name, own: known.own } : { name: name ?? '', own: false };
}

const toOrderLine = (line: SaidLine): Line => ({
  name: line.name,
  qty: getQuantity(line),
  ...(line.brand && { brand: line.brand }),
  ...(line.colour && { colour: cleanColourName(line.colour) }),
  ...(line.size && { size: cleanSize(line.size) }),
  ...(line.price && line.price > 0 && { price: line.price }),
  ...(line.currency && { currency: line.currency }),
  ...(line.code && { code: line.code }),
});
