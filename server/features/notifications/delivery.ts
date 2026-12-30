import { AppError } from '../../../domain/app-error.ts';
import type { Notice } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { decodeUrl } from '../../http/decode-url.ts';
import { sendTo } from '../../http/safe-fetch.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { getAppUrl, getSubscriptions, sendToPhones } from './phones.ts';

async function sendToTopic(
  context: AppContext,
  message: { title: string; body?: string; url?: string },
): Promise<boolean | null> {
  const address = getAddress(context.store.getSettings().ntfy);
  if (!address) {
    return null;
  }

  const { server, topic } = readAddress(address);

  if (!/^https?:$/.test(address.protocol) || !topic) {
    setIntegrationStatus(
      context,
      'ntfy',
      'error',
      'The address must end with a topic, like https://ntfy.sh/my-topic.',
    );

    return null;
  }

  const authorization = getAuthorization(address);

  try {
    const response = await sendTo(new URL(server), {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', ...(authorization && { authorization }) },
      body: JSON.stringify({
        topic,
        title: message.title.slice(0, 200),
        message: (message.body || message.title).slice(0, 1000),
        ...(message.url && { click: message.url }),
      }),
    });

    await response.body?.cancel();

    if (!response.ok) {
      setIntegrationStatus(context, 'ntfy', 'error', getRefusal(response.status));
      return false;
    }

    setIntegrationStatus(context, 'ntfy', 'on');
    return true;
  } catch {
    setIntegrationStatus(context, 'ntfy', 'error', 'ntfy could not be reached.');
    return false;
  }
}

function getAddress(setting: string | undefined): URL | null {
  if (!setting) {
    return null;
  }

  try {
    return new URL(setting);
  } catch {
    return null;
  }
}

function readAddress(address: URL) {
  const path = address.pathname.split('/').filter(Boolean);
  const topic = decodeUrl(path.pop() ?? '');
  const folders = path.map(folder => folder + '/').join('');
  return { topic, server: address.origin + '/' + folders + address.search };
}

function getAuthorization({ username, password }: URL) {
  if (!username) {
    return undefined;
  }

  const login = `${decodeUrl(username)}:${decodeUrl(password)}`;
  return 'Basic ' + Buffer.from(login).toString('base64');
}

const getRefusal = (status: number) =>
  status === 401 || status === 403
    ? 'ntfy refused this topic. Check the user and password in the address.'
    : `ntfy answered ${status}.`;

export const canReachPerson = (context: AppContext) =>
  getSubscriptions(context).length > 0 || !!context.store.getSettings().ntfy;

const getAbsoluteLink = (context: AppContext, link = '') => {
  if (/^https?:\/\//.test(link)) {
    return link;
  }

  const address = getAppUrl(context);
  return address ? address + '/' + link.replace(/^\//, '') : undefined;
};

type Message = Pick<Notice, 'key' | 'title' | 'body' | 'link' | 'kind'>;

export async function sendMessage(context: AppContext, message: Message, ttl = 12 * 3600) {
  const { key, title, body, link = '', kind } = message;
  const url = getAbsoluteLink(context, link);

  const payload = JSON.stringify({
    title: title.slice(0, 120),
    body: (body ?? '').slice(0, 400),
    link,
    url: url ?? '/' + link,
    tag: key.slice(0, 120),
    kind,
  });

  const phones = await sendToPhones(context, { key, payload, ttl });
  const topicTookIt = await sendToTopic(context, { title, body, url });

  return {
    sent: phones.sent + (topicTookIt === true ? 1 : 0),
    failed: phones.failed + (topicTookIt === false ? 1 : 0),
    gone: phones.gone,
  };
}

export async function sendTestMessage(context: AppContext) {
  if (!canReachPerson(context)) {
    throw new AppError(
      409,
      'no_push',
      'No phone is set up for notifications yet. Turn them on first.',
    );
  }

  const { sent, gone } = await sendMessage(
    context,
    {
      key: 'test',
      kind: 'setup',
      title: 'Notifications work',
      body: 'This is how Komoda will remind you.',
      link: '#today',
    },
    300,
  );
  if (!sent) {
    throw new AppError(502, 'push_failed', getReasonNothingWasSent(context, gone > 0));
  }

  return { sent };
}

function getReasonNothingWasSent({ store }: AppContext, isPhoneGone: boolean) {
  if (isPhoneGone) {
    return 'That phone is no longer registered. Turn notifications off and on again.';
  }

  const push = store.get('integration', 'push');
  if (push?.state === 'error') {
    return push.detail!;
  }

  return store.get('integration', 'ntfy')?.detail ?? 'The notification could not be sent.';
}
