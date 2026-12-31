import { type Order } from '@komoda/documents/orders/order-types.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { toDayKey } from '@komoda/domain/time.ts';
import type { ParsedMail } from 'mailparser';
import type { AppContext } from '../../context.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { Retry } from '../../jobs/jobs.ts';
import { addNotice } from '../notifications/notifications.ts';
import { type FoundMessage, readNewGmail, readNewImap } from './fetch-mail.ts';
import { hasGmail } from './gmail.ts';
import { parseMail, readOrderFromMessage, saveInlinePictures } from './intake/mail-message.ts';
import { addLines, getLineKey } from './intake/order-drafts.ts';
import type { MailLogin } from './mailbox.ts';
import { getReturnedItems, markReturned } from './returns.ts';

const HOUR = 36e5;
const DAY = 24 * HOUR;

interface Scan {
  read: number;
  added: number;
  back: number;
  shops: string[];
}

export const hasMail = (context: AppContext) => hasGmail(context) || context.secrets.has('mail');

async function scanMail(context: AppContext, { months }: { months?: number } = {}): Promise<Scan> {
  const login = context.secrets.json<MailLogin>('mail');
  const usesGmail = hasGmail(context);
  if (!login && !usesGmail) {
    throw new AppError(409, 'no_mail', 'Connect a mailbox in You, Connections first.');
  }

  const scan: Scan = { read: 0, added: 0, back: 0, shops: [] };
  const shops = shopsToLookFor(context);

  if (!shops.length) {
    setIntegrationStatus(
      context,
      'mail',
      'on',
      'No shops to search for. Add some in You, Connections.',
    );

    return scan;
  }

  setIntegrationStatus(context, 'mail', 'on', 'Looking for order emails');
  const readAll = getMessageReader(context, scan);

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

function shopsToLookFor(context: AppContext) {
  const names = context.store.getSettings().mailShops.map(shop =>
    shop
      .trim()
      .toLowerCase()
      .replace(/^@|["\\()]/g, ''),
  );

  return [...new Set(names.filter(name => name.length > 2))];
}

const getItemsWord = (count: number) => (count === 1 ? 'item' : 'items');

const getSummary = ({ added, shops }: Scan) =>
  added ? `${added} new ${getItemsWord(added)} from ${shops.join(', ')}` : 'No new orders';

function getMessageReader(context: AppContext, scan: Scan) {
  let lastSaid = Date.now();

  return async (messages: FoundMessage[]) => {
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
        : 'Something went wrong while reading the mailbox. Komoda will try again.',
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
      title: `${added} ${getItemsWord(added)} from your order emails`,
      body: `From ${shops.join(', ')}. Check and add ${added === 1 ? 'it' : 'them'}.`,
      link: '#add',
    },
    { push },
  );

const SCAN_EVERY: Record<string, number> = { daily: DAY, weekly: 7 * DAY };

export function isMailScanDue(context: AppContext, now = Date.now()) {
  const gap = SCAN_EVERY[context.store.getSettings().mailEvery] ?? Infinity;
  const last = context.store.getValue<number>('mail:last') ?? 0;
  return hasMail(context) && now - last >= gap - HOUR;
}
