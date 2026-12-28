// What went back to a shop or was cancelled: drafts get a note, things already in the wardrobe get a notice, and orders read later skip those lines.
import { DAY } from '../../../domain/time.ts';
import type { AppContext } from '../../context.ts';
import { addNotice } from '../notifications/notifications.ts';
import { updateDraft } from './intake/drafts.ts';
import { findMatchingItems, getLineKey } from './intake/order-drafts.ts';
import { type Line, type Order } from './order-types.ts';

const MOST_ORDERS_KEPT = 400;

interface OrderSentBack {
  at: number;
  kind: 'return' | 'cancel';
  /** the keys of the lines that went back. None means that the message did not say which. */
  lines: string[];
}
type SentBackByOrder = Record<string, OrderSentBack>;

export const getReturnedItems = (context: AppContext, orderId: string): OrderSentBack | undefined =>
  context.store.getValue<SentBackByOrder>('mail:back')?.[orderId];

/** Marks what a return or a cancellation is about. */
export async function markReturned(context: AppContext, order: Order) {
  const day = dayAndMonth(order.at);
  const note = `${order.kind === 'cancel' ? 'Cancelled' : 'Returned'} at ${order.shop} on ${day}.`;
  if (order.id) {
    remember(context, order.id, order);
  }
  if (order.lines.length) {
    for (const line of order.lines) {
      await markLine(context, order, line, note);
    }
    return;
  }
  const drafts = order.id
    ? context.store.getAll('draft').filter(draft => draft.orderId === order.id)
    : [];
  for (const draft of drafts) {
    addNote(
      context,
      draft.id,
      order.kind === 'cancel' ? note : `Part of this order went back to ${order.shop} on ${day}.`,
    );
  }
}

const dayAndMonth = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

function remember(context: AppContext, orderId: string, { at, kind, lines }: Order) {
  const saved = context.store.getValue<SentBackByOrder>('mail:back') ?? {};
  const others = Object.entries(saved)
    .filter(([id]) => id !== orderId)
    .slice(-MOST_ORDERS_KEPT);
  const known = saved[orderId]?.lines ?? [];
  context.store.setValue(
    'mail:back',
    Object.fromEntries([
      ...others,
      [orderId, { at, kind, lines: [...new Set([...known, ...lines.map(getLineKey)])] }],
    ]),
  );
}

/** Notes it on the drafts of this line. When there are none, asks about the garments that came from it. */
async function markLine(context: AppContext, order: Order, line: Line, note: string) {
  const found = findMatchingItems(context, line, order.shop);
  const drafts = found.drafts.filter(
    draft => !order.id || !draft.orderId || draft.orderId === order.id,
  );
  for (const draft of drafts.slice(0, line.qty)) {
    addNote(context, draft.id, note);
  }
  if (drafts.length) {
    return;
  }
  const items = found.items.filter(
    item => item.src.price === 'order' && (!item.bought || item.bought <= order.at + DAY),
  );
  for (const item of items.slice(0, line.qty)) {
    await addNotice(context, {
      key: `back:${item.id}`,
      kind: 'mail',
      title: `${item.name} went back to ${order.shop}`,
      body: 'It is still in your wardrobe. Remove it if you no longer have it.',
      link: `#item-${item.id}`,
    });
  }
}

const addNote = (context: AppContext, draftId: string, note: string) =>
  updateDraft(context, draftId, draft =>
    draft.notes?.includes(note) ? {} : { notes: [note, ...(draft.notes ?? [])] },
  );
