import { isIP } from 'node:net';
import { ImapFlow } from 'imapflow';
import { AppError } from '../../../domain/app-error.ts';
import {
  getPublicAddresses,
  isHomeNetworkAllowed,
  isPrivateAllowed,
} from '../../http/network-address.ts';

export interface MailLogin {
  host: string;
  port: number;
  user: string;
  pass: string;
  tls: boolean;
}

const HOSTS: [RegExp, string][] = [
  [/@(?:gmail|googlemail)\./i, 'imap.gmail.com'],
  [/@(?:icloud|me|mac)\.com$/i, 'imap.mail.me.com'],
  [/@yahoo\./i, 'imap.mail.yahoo.com'],
  [/@(?:fastmail|sent|fastmail\.fm)\./i, 'imap.fastmail.com'],
  [/@gmx\.(?:net|de|at|ch)$/i, 'imap.gmx.net'],
  [/@gmx\./i, 'imap.gmx.com'],
  [/@web\.de$/i, 'imap.web.de'],
  [/@t-online\.de$/i, 'secureimap.t-online.de'],
  [/@aol\./i, 'imap.aol.com'],
  [/@zoho\./i, 'imap.zoho.com'],
  [/@orange\.fr$/i, 'imap.orange.fr'],
  [/@(?:mailbox\.org)$/i, 'imap.mailbox.org'],
  [/@posteo\./i, 'posteo.de'],
];

export const getMailHost = (user: string) => HOSTS.find(([address]) => address.test(user))?.[1];
const OUTLOOK = /@(?:outlook|hotmail|live|msn)\./i;
const NEEDS_APP_PASSWORD = /gmail|google|icloud|mail\.me|yahoo|aol/i;

export async function withMailbox<T>(
  login: MailLogin,
  work: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  const client = getClientFor(login, await findServer(login.host));

  try {
    await client.connect();
    return await work(client);
  } catch (error) {
    throw createMailError(error, login);
  } finally {
    await Promise.race([
      client.logout().catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 3000).unref()),
    ]);

    client.close();
  }
}

async function findServer(host: string) {
  if (isHomeNetworkAllowed()) {
    return { host };
  }

  const [{ address }] = await getPublicAddresses(host);
  return { host: address, ...(!isIP(host) && { servername: host }) };
}

function getClientFor(login: MailLogin, server: { host: string; servername?: string }) {
  const mayBePlain = isPrivateAllowed() && /^(?:127\.|localhost$)/.test(login.host);

  const client = new ImapFlow({
    ...server,
    port: login.port,
    secure: login.tls,
    ...(!login.tls && !mayBePlain && { doSTARTTLS: true }),
    auth: { user: login.user, pass: login.pass },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 15_000,
    greetingTimeout: 12_000,
    socketTimeout: 180_000,
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    clientInfo: { name: 'Komoda' },
  });

  client.on('error', () => {});
  return client;
}

export const checkMailbox = (login: MailLogin) =>
  withMailbox(login, async client => {
    const inbox = await client.mailboxOpen('INBOX', { readOnly: true });
    return { messages: inbox.exists };
  });

interface ConnectionError {
  code?: unknown;
  message?: string;
  responseText?: string;
  response?: { text?: string };
  authenticationFailed?: boolean;
}

function createMailError(error: unknown, login: MailLogin): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const { host, port } = login;
  const details = (error ?? {}) as ConnectionError;
  const code = String(details.code ?? '');
  const text = `${details.message ?? ''} ${details.responseText ?? ''} ${details.response?.text ?? ''}`;

  if (
    details.authenticationFailed ||
    /AUTHENTICATIONFAILED|invalid credentials|login fail|authenticate fail/i.test(text)
  ) {
    return new AppError(409, 'mail_login', refusedLogin(login));
  }

  if (/ENOTFOUND|EAI_AGAIN/.test(code)) {
    return new AppError(
      400,
      'mail_host',
      `There is no mail server called ${host}. Check the spelling.`,
    );
  }

  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS|ALTNAME/i.test(code + text)) {
    return new AppError(
      502,
      'mail_tls',
      `${host} has a security certificate that cannot be trusted, so the password was not sent.`,
    );
  }

  if (/STARTTLS/i.test(text)) {
    return new AppError(
      502,
      'mail_tls',
      `${host} offers no encryption on port ${port}, so the password was not sent. Use port 993 with TLS.`,
    );
  }

  return new AppError(
    502,
    'mail_down',
    `${host} did not answer on port ${port}. Check the server name and port.`,
  );
}

function refusedLogin({ user, host }: MailLogin) {
  if (OUTLOOK.test(user)) {
    return 'Outlook and Hotmail no longer accept passwords from apps like this. Forward order emails to another mailbox, or save them as .eml files and add those.';
  }

  const advice = NEEDS_APP_PASSWORD.test(host)
    ? "It needs an app password, made in your account's security settings, not the usual password."
    : 'Check both, and whether IMAP is switched on for the mailbox.';

  return `${host} did not accept that address and password. ${advice}`;
}
