import { getLocalDate } from '../../../domain/time.ts';
import type { AppContext } from '../../context.ts';
import { disconnectGoogle, fetchGoogle, isConnected } from '../session/google.ts';

const MOST_MESSAGES = 5000;
const AT_ONCE = 10;

const getApiAddress = () =>
  (process.env.GMAIL_BASE_URL || 'https://gmail.googleapis.com').replace(/\/+$/, '') +
  '/gmail/v1/users/me';

const getFromGmail = <T>(context: AppContext, path: string) =>
  fetchGoogle<T>(context, 'mail', getApiAddress() + path);

export const hasGmail = (context: AppContext) => isConnected(context, 'mail');
export const disconnectGmail = (context: AppContext) => disconnectGoogle(context, 'mail');

export const getGmailAddress = (context: AppContext) =>
  getFromGmail<{ emailAddress: string; messagesTotal?: number }>(context, '/profile');

export function buildGmailQuery(shops: string[], since: number) {
  const day = getLocalDate(since);
  const senders = shops.map(shop => (/\s/.test(shop) ? `"${shop}"` : shop)).join(' OR ');
  return `from:(${senders}) after:${day.getFullYear()}/${day.getMonth() + 1}/${day.getDate()}`;
}

export interface GmailMessage {
  id: string;
  subject: string;
  at: number;
  size: number;
}

export async function listGmailMessages(
  context: AppContext,
  shops: string[],
  since: number,
  skip: (id: string) => boolean,
): Promise<GmailMessage[]> {
  const ids = await getMessageIds(context, buildGmailQuery(shops, since));
  const unread = ids.filter(id => !skip(id));
  const messages: GmailMessage[] = [];

  for (let i = 0; i < unread.length; i += AT_ONCE) {
    const some = unread.slice(i, i + AT_ONCE);
    messages.push(...(await Promise.all(some.map(id => describeMessage(context, id)))));
  }

  return messages;
}

async function getMessageIds(context: AppContext, query: string) {
  const ids: string[] = [];
  let pageToken = '';

  do {
    const search = new URLSearchParams({
      q: query,
      maxResults: '500',
      ...(pageToken && { pageToken }),
    });

    const page = await getFromGmail<{ messages?: { id: string }[]; nextPageToken?: string }>(
      context,
      `/messages?${search}`,
    );

    ids.push(...(page.messages ?? []).map(message => message.id));
    pageToken = page.nextPageToken ?? '';
  } while (pageToken && ids.length < MOST_MESSAGES);

  return ids;
}

async function describeMessage(context: AppContext, id: string): Promise<GmailMessage> {
  const message = await getFromGmail<{
    internalDate: string;
    sizeEstimate?: number;
    payload?: { headers?: { name: string; value: string }[] };
  }>(context, `/messages/${id}?format=metadata&metadataHeaders=Subject`);

  const subject = message.payload?.headers?.find(header => /^subject$/i.test(header.name));

  return {
    id,
    subject: subject?.value ?? '',
    at: +message.internalDate,
    size: message.sizeEstimate ?? 0,
  };
}

export async function getGmailMessage(context: AppContext, id: string) {
  const { raw } = await getFromGmail<{ raw: string }>(context, `/messages/${id}?format=raw`);
  return Buffer.from(raw, 'base64url');
}
