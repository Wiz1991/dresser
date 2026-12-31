import { toComparableText } from '@komoda/documents/orders/clean-lines.ts';
import { type Line, type Order } from '@komoda/documents/orders/order-types.ts';
import { toItem } from '@komoda/documents/orders/orders.ts';
import { getOriginalWording } from '@komoda/domain/clothes/wording.ts';
import { DAY } from '@komoda/domain/time.ts';
import type { Draft, Item } from '@komoda/domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { createId } from '../../../database/store/id.ts';

const MOST_PIECES = 100;
const SAME_PURCHASE = 45 * DAY;

export const getLineKey = (line: Pick<Line, 'name' | 'size'>) =>
  `${toComparableText(line.name)}|${toComparableText(line.size)}`;

export const findMatchingItems = (context: AppContext, line: Line, shop: string) => ({
  drafts: context.store.getAll('draft').filter(draft => isSameThing(draft.item, line, shop)),
  items: context.store.getAll('item').filter(item => isSameThing(item, line, shop)),
});

function isSameThing(item: Partial<Item>, line: Line, shop: string) {
  if (item.store !== shop) {
    return false;
  }

  const isSameCode =
    !!line.code &&
    toComparableText(item.code) === toComparableText(line.code) &&
    (!line.size || item.size === line.size);

  const isSameName =
    toComparableText(getOriginalWording(item, 'name')) === toComparableText(line.name) &&
    (item.size ?? '') === (line.size ?? '');

  return isSameCode || isSameName;
}

type Purchase = Pick<Order, 'shop' | 'id' | 'lines'> & { at?: number };

interface Source {
  from: 'mail' | 'receipt';
  skip?: (line: Line) => boolean;
  doubt?: boolean;
  pics?: Map<string, string>;
}

export function addLines(context: AppContext, purchase: Purchase, source: Source): Draft[] {
  const { store, jobs } = context;
  const added: Draft[] = [];

  for (const { line, nth } of splitPieces(purchase.lines)) {
    if (added.length >= MOST_PIECES) {
      break;
    }
    if (source.skip?.(line)) {
      continue;
    }
    if (!purchase.id && nth === 0 && isBoughtAlready(context, line, purchase)) {
      continue;
    }

    store.change(() => {
      const isNew = store.markHandled(getPieceKey(purchase, line, nth));
      if (!isNew && !(source.from === 'receipt' && takeBackDiscarded(context, line, purchase))) {
        return;
      }

      const draft = getDraft(context, line, purchase, source);
      store.save('draft', draft);
      added.push(draft);

      jobs.add('draft.shop', {
        id: draft.id,
        image: line.image && /^https?:/i.test(line.image) ? line.image : undefined,
        url: line.url,
      });
    });
  }

  return added;
}

function* splitPieces(lines: Line[]) {
  const counts = new Map<string, number>();

  for (const line of lines) {
    for (let i = 0; i < line.qty; i++) {
      const key = getLineKey(line);
      const nth = counts.get(key) ?? 0;
      counts.set(key, nth + 1);
      yield { line, nth };
    }
  }
}

const getPurchaseKey = ({ shop, id, at = Date.now() }: Omit<Purchase, 'lines'>) =>
  `${toComparableText(shop)}:${id ?? Math.floor(at / DAY)}`;

const getPieceKey = (purchase: Purchase, line: Line, nth: number) =>
  `line:${getPurchaseKey(purchase)}:${getLineKey(line)}:${nth}`;

const getDiscardedKey = (purchase: Omit<Purchase, 'lines'>, line: Pick<Line, 'name' | 'size'>) =>
  `discarded:${getPurchaseKey(purchase)}:${getLineKey(line)}`;

export function rememberDiscarded({ store }: AppContext, draft: Draft) {
  const { item, orderId, orderedAt, created } = draft;
  const name = getOriginalWording(item, 'name');

  if (name && (draft.from === 'mail' || draft.from === 'receipt')) {
    const purchase = { shop: item.store ?? '', id: orderId, at: orderedAt ?? created };
    store.markHandled(getDiscardedKey(purchase, { name, size: item.size }));
  }
}

function takeBackDiscarded(context: AppContext, line: Line, purchase: Purchase) {
  const key = getDiscardedKey(purchase, line);
  if (!context.store.isHandled(key) || isBoughtAlready(context, line, purchase)) {
    return false;
  }

  context.store.clearHandled(key);
  return true;
}

function isBoughtAlready(context: AppContext, line: Line, { shop, at = Date.now() }: Purchase) {
  const isNear = (time: number) => Math.abs(time - at) < SAME_PURCHASE;
  const { drafts, items } = findMatchingItems(context, line, shop);

  return (
    drafts.some(draft => isNear(draft.orderedAt ?? draft.created)) ||
    items.some(item => isNear(item.bought ?? item.created))
  );
}

function getDraft(context: AppContext, line: Line, purchase: Purchase, source: Source): Draft {
  const { shop, at } = purchase;

  const { item, unsure } = toItem(line, {
    shop,
    at,
    currency: context.store.getSettings().currency,
    from: source.from === 'mail' ? 'order' : 'receipt',
  });

  if (source.doubt) {
    markAllDoubtful(item, unsure);
  }

  const picture = line.image && source.pics?.get(line.image);
  const twin = findMatchingItems(context, line, shop).items.find(
    one => !at || !one.bought || Math.abs(one.bought - at) > DAY,
  );
  const twinName = twin && `${twin.name}${twin.size ? `, ${twin.size}` : ''}`;

  return {
    id: createId('d'),
    from: source.from,
    state: 'working',
    step: 'Getting the picture',
    item: { ...item, ...(picture && { photos: { shop: picture } }) },
    unsure,
    orderedAt: at,
    created: Date.now(),
    ...(purchase.id && { orderId: purchase.id }),
    ...(twin && { notes: [`You may already have this: ${twinName}.`] }),
  };
}

function markAllDoubtful(item: Partial<Item>, unsure: string[]) {
  for (const fact of ['name', 'type', 'size', 'colour', 'price'] as const) {
    if (!unsure.includes(fact)) {
      unsure.push(fact);
    }
    if (item.src?.[fact]) {
      item.src[fact] = 'guess';
    }
  }
}
