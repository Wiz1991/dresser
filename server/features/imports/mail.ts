// Reading order emails, from Gmail with Google's permission (gmail.ts) or from any other mailbox over IMAP (mailbox.ts). What is new is found in new-mail.ts.

import type { ParsedMail } from 'mailparser';
import { AppError } from '../../../domain/fail.ts';
import { toDayKey } from '../../../domain/time.ts';
import type { AppContext } from '../../context.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { Retry } from '../../jobs/jobs.ts';
import { addNotice } from '../notifications/notifications.ts';
import { type FoundMessage, readNewGmail, readNewImap } from './fetch-mail.ts';
import { hasGmail } from './gmail.ts';
import { parseMail, readOrderFromMessage, saveInlinePictures } from './intake/mail-message.ts';
import { addLines, getLineKey } from './intake/order-drafts.ts';
import type { MailLogin } from './mailbox.ts';
import { type Order } from './order-types.ts';
import { getReturnedItems, markReturned } from './returns.ts';

const HOUR = 36e5;
const DAY = 24 * HOUR;

interface Scan {
  read: number;
  added: number;
  back: number;
  shops: string[];
}

/** Whether there is anything to read. */
export const hasMail = (context: AppContext) => hasGmail(context) || context.secrets.has('mail');

/** Reads new order emails, or everything of the last `months` when given. */
async function scanMail(context: AppContext, { months }: { months?: number } = {}): Promise<Scan> {
  const login = context.secrets.json<MailLogin>('mail');
  const usesGmail = hasGmail(context);
  if (!login && !usesGmail) {
    throw new AppError(409, 'no_mail', 'Connect a mailbox in Settings first.');
  }
  const scan: Scan = { read: 0, added: 0, back: 0, shops: [] };
  const shops = shopsToLookFor(context);
  if (!shops.length) {
    setIntegrationStatus(context, 'mail', 'on', 'No shops to look for. Add some in Settings.');
    return scan;
  }
  setIntegrationStatus(context, 'mail', 'on', 'Looking for order emails');
  const readAll = messageReader(context, scan);
  if (usesGmail) {
    await readNewGmail(context, { months, shops }, readAll);
  }
  if (login) {
    await readNewImap(context, login, { months, shops }, readAll);
  }
  context.store.setValue('mail:last', Date.now());
  setIntegrationStatus(context, 'mail', 'on', getSummary(scan));
  return scan;
}

/** The names from Settings, without the characters that mean something in a search. */
function shopsToLookFor(context: AppContext) {
  const names = context.store.getSettings().mailShops.map(shop =>
    shop
      .trim()
      .toLowerCase()
      .replace(/^@|["\\()]/g, ''),
  );
  return [...new Set(names.filter(name => name.length > 2))];
}

const thingsWord = (count: number) => (count === 1 ? 'thing' : 'things');
const getSummary = ({ added, shops }: Scan) =>
  added ? `${added} new ${thingsWord(added)} from ${shops.join(', ')}` : 'No new orders';

/** Reads the messages it is given one after the other, counts them in `scan` and says in Settings how far it is. */
function messageReader(context: AppContext, scan: Scan) {
  let lastSaid = Date.now();
  return async (messages: FoundMessage[]) => {
    // returns first, so that what went back is not offered; then the newest orders
    messages.sort((a, b) => +(a.kind === 'order') - +(b.kind === 'order') || b.at - a.at);
    for (const [i, message] of messages.entries()) {
      if (i === 0 || Date.now() - lastSaid > 1200) {
        lastSaid = Date.now();
        setIntegrationStatus(
          context,
          'mail',
          'on',
          `Reading order email ${i + 1} of ${messages.length}`,
        );
      }
      if (context.store.isHandled(message.key)) {
        continue;
      }
      const source = await message.read();
      if (source) {
        await readMessage(context, source, scan);
        // only now: a message that failed half-way is read again next time
        context.store.markHandled(message.key);
      }
    }
  };
}

async function readMessage(context: AppContext, source: Buffer, scan: Scan) {
  let mail: ParsedMail;
  let order: Order;
  try {
    mail = await parseMail(source);
    order = await readOrderFromMessage(context, mail);
  } catch (error) {
    if (error instanceof AppError && error.code !== 'unreadable') {
      throw error;
    }
    // one broken or crafted message must not keep the others from being read
    context.log.warn({ err: (error as Error).message }, 'unreadable email');
    return;
  }
  scan.read++;
  if (order.kind === 'return' || order.kind === 'cancel') {
    await markReturned(context, order);
    scan.back++;
  } else if (order.kind === 'order' && order.lines.length) {
    await addOrder(context, mail, order, scan);
  }
}

/** Makes drafts of an order, without the lines that a return or cancellation read before was about. */
async function addOrder(context: AppContext, mail: ParsedMail, order: Order, scan: Scan) {
  const back = order.id ? getReturnedItems(context, order.id) : undefined;
  const saysWhichLines = !!back?.lines.length;
  if (back?.kind === 'cancel' && !saysWhichLines) {
    return;
  }
  const stillBack = [...(back?.lines ?? [])];
  const drafts = addLines(context, order, {
    from: 'mail',
    pics: await saveInlinePictures(context, mail, order.lines),
    skip: line => {
      const i = stillBack.indexOf(getLineKey(line));
      return i >= 0 && !!stillBack.splice(i, 1);
    },
  });
  scan.added += drafts.length;
  if (drafts.length && !scan.shops.includes(order.shop)) {
    scan.shops.push(order.shop);
  }
  if (back && !saysWhichLines) {
    await markReturned(context, { ...order, kind: 'return', at: back.at, lines: [] });
  }
}

/** Job mail.scan. */
export async function runScan(
  context: AppContext,
  options: { months?: number; quiet?: boolean } = {},
) {
  try {
    const scan = await scanMail(context, options);
    if (scan.added) {
      await tellAbout(context, scan, !options.quiet);
    }
  } catch (error) {
    setIntegrationStatus(
      context,
      'mail',
      'error',
      error instanceof AppError
        ? error.message
        : 'Something went wrong while reading the mailbox. It will be tried again.',
    );
    if (!(error instanceof AppError)) {
      throw error;
    }
    if (['mail_down', 'ai_down'].includes(error.code)) {
      throw new Retry(error.message, 10 * 60_000);
    }
    throw Object.assign(error, { final: true });
  }
}

const tellAbout = (context: AppContext, { added, shops }: Scan, push: boolean) =>
  addNotice(
    context,
    {
      key: `mail:${toDayKey(Date.now())}`,
      kind: 'mail',
      title: `${added} ${thingsWord(added)} from your order emails`,
      body: `From ${shops.join(', ')}. Have a look and add ${added === 1 ? 'it' : 'them'}.`,
      link: '#add',
    },
    { push },
  );

const SCAN_EVERY: Record<string, number> = { daily: DAY, weekly: 7 * DAY };
/** Whether the schedule in Settings asks for a scan now. */
export function isMailScanDue(context: AppContext, now = Date.now()) {
  const gap = SCAN_EVERY[context.store.getSettings().mailEvery] ?? Infinity;
  const last = context.store.getValue<number>('mail:last') ?? 0;
  return hasMail(context) && now - last >= gap - HOUR;
}
