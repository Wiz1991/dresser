import { createHash } from 'node:crypto';
import { type OrderKind } from '@komoda/documents/orders/order-types.ts';
import { getMessageKind } from '@komoda/documents/orders/order-words.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { DAY } from '@komoda/domain/time.ts';
import type { ImapFlow } from 'imapflow';
import type { AppContext } from '../../context.ts';
import { buildGmailQuery, type GmailMessage, getGmailMessage, listGmailMessages } from './gmail.ts';
import { type MailLogin, withMailbox } from './mailbox.ts';

export interface FoundMessage {
  kind: OrderKind;
  at: number;
  key: string;
  read: () => Promise<Buffer | null>;
}

interface Search {
  months?: number;
  shops: string[];
}

type ReadAll = (messages: FoundMessage[]) => Promise<void>;

const MONTH = 30.5 * DAY;
const MONTHS_THE_FIRST_TIME = 18;
const LARGEST = 15e6;

const hash = (text: string) => createHash('sha256').update(text).digest('base64url').slice(0, 24);
const getMonthsAgo = (months: number) => Date.now() - months * MONTH;

export async function readNewGmail(context: AppContext, search: Search, readAll: ReadAll) {
  const last = context.store.getValue<{ since: number; shops: string[] }>('mail:gmail');
  const now = Date.now();
  const start = getMonthsAgo(search.months ?? MONTHS_THE_FIRST_TIME);
  const getKey = (id: string) => 'mail:g:' + hash(id);
  const wasRead = (id: string) => context.store.isHandled(getKey(id));
  const messages = new Map<string, GmailMessage>();

  const look = async (shops: string[], since: number) => {
    for (const some of splitIntoGroups(shops, 20)) {
      for (const message of await listGmailMessages(context, some, since, wasRead)) {
        messages.set(message.id, message);
      }
    }
  };

  if (search.months || !last) {
    await look(search.shops, start);
  } else {
    await look(search.shops, last.since - 2 * DAY);
    await look(getAddedShops(search.shops, last.shops), start);
  }

  const found = [...messages.values()]
    .filter(message => message.size < LARGEST)
    .map(message => ({
      kind: getMessageKind(message.subject),
      at: message.at,
      key: getKey(message.id),
      read: () => findGmailMessage(context, message.id),
    }))
    .filter(message => message.kind !== 'other');

  await readAll(found);
  context.store.setValue('mail:gmail', { since: now, shops: search.shops });
}

const findGmailMessage = (context: AppContext, id: string) =>
  getGmailMessage(context, id).catch(error => {
    if (error instanceof AppError && error.code === 'gone') {
      return null;
    }

    throw error;
  });

const getAddedShops = (shops: string[], before: string[]) =>
  shops.filter(shop => !before.includes(shop));

function splitIntoGroups<T>(list: T[], size: number): T[][] {
  const groups: T[][] = [];

  for (let i = 0; i < list.length; i += size) {
    groups.push(list.slice(i, i + size));
  }

  return groups;
}

interface Cursor {
  validity: string;
  uid: number;
  since: number;
  shops: string[];
}

export const readNewImap = (
  context: AppContext,
  login: MailLogin,
  search: Search,
  readAll: ReadAll,
) =>
  withMailbox(login, async client => {
    const cursors = context.store.getValue<Record<string, Cursor>>('mail:cursor') ?? {};
    const account = hash(login.user).slice(0, 8);
    const folders = openFolders(client);
    const reached: Record<string, Cursor> = {};
    const found: FoundMessage[] = [];

    for (const path of await foldersToRead(client)) {
      const box = await folders.open(path);
      const validity = String(box.uidValidity);
      const cursorKey = `${account}:${path}`;
      const saved: Cursor | undefined = cursors[cursorKey];
      const last = saved?.validity === validity ? saved : undefined;
      const since = search.months
        ? getMonthsAgo(search.months)
        : (last?.since ?? getMonthsAgo(MONTHS_THE_FIRST_TIME));

      const uids = await getNewUids(client, login, search, since, last);

      for await (const message of getEnvelopes(client, uids)) {
        const kind = getMessageKind(message.envelope?.subject ?? '');
        const id = message.envelope?.messageId || `${path}:${validity}:${message.uid}`;
        const key = `mail:${account}:${hash(id)}`;

        if (kind !== 'other' && (message.size ?? 0) < LARGEST && !context.store.isHandled(key)) {
          const at = +(message.envelope?.date ?? 0);
          found.push({ kind, at, key, read: () => folders.read(path, message.uid) });
        }
      }

      reached[cursorKey] = {
        validity,
        uid: Math.max((search.months && last?.uid) || 0, (box.uidNext ?? 1) - 1),
        since: Math.min(since, last?.since ?? since),
        shops: search.shops,
      };
    }

    await readAll(found);
    context.store.setValue('mail:cursor', { ...cursors, ...reached });
  });

const isGmail = (client: ImapFlow) => client.capabilities.has('X-GM-EXT-1');

async function foldersToRead(client: ImapFlow) {
  const folders = await client.list();
  const allMail = folders.find(folder => folder.specialUse === '\\All')?.path;
  if (isGmail(client) && allMail) {
    return [allMail];
  }

  const archives = folders.filter(folder => folder.specialUse === '\\Archive');
  return ['INBOX', ...archives.map(folder => folder.path)];
}

function openFolders(client: ImapFlow) {
  let openPath = '';

  const open = async (path: string) => {
    const box = await client.mailboxOpen(path, { readOnly: true });
    openPath = path;
    return box;
  };

  const read = async (path: string, uid: number) => {
    if (openPath !== path) {
      await open(path);
    }

    const message = await client.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
    return (message && message.source) || null;
  };

  return { open, read };
}

async function getNewUids(
  client: ImapFlow,
  login: MailLogin,
  search: Search,
  since: number,
  last: Cursor | undefined,
) {
  const uids = new Set<number>();

  const look = async (shops: string[], firstUid?: number) => {
    for (const some of splitIntoGroups(shops, 12)) {
      const matches = await client.search(buildImapQuery(client, some, since, firstUid), {
        uid: true,
      });
      if (!matches) {
        throw new AppError(502, 'mail_search', `${login.host} couldn’t search the mailbox.`);
      }

      for (const uid of matches) {
        if (!firstUid || uid >= firstUid) {
          uids.add(uid);
        }
      }
    }
  };

  if (search.months || !last) {
    await look(search.shops);
  } else {
    await look(search.shops, last.uid + 1);
    await look(getAddedShops(search.shops, last.shops));
  }

  return [...uids].sort((a, b) => b - a);
}

function buildImapQuery(client: ImapFlow, shops: string[], since: number, firstUid?: number) {
  const senders = shops.map(shop => ({ from: shop }));
  const fromShops = senders.length > 1 ? { or: senders } : senders[0];

  return {
    ...(isGmail(client)
      ? { gmraw: buildGmailQuery(shops, since) }
      : { ...fromShops, since: new Date(since) }),
    ...(firstUid && { uid: `${firstUid}:*` }),
  } as Parameters<ImapFlow['search']>[0];
}

async function* getEnvelopes(client: ImapFlow, uids: number[]) {
  for (const some of splitIntoGroups(uids, 200)) {
    yield* client.fetch(some.join(','), { uid: true, envelope: true, size: true }, { uid: true });
  }
}
