// Web Push: the phones of a person, and sending to them.
import { createHash } from 'node:crypto';
import { Agent } from 'node:https';
import * as webpush from 'web-push';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';
import { lookupPublicAddress } from '../../http/network-address.ts';
import { setIntegrationStatus } from '../../integrations.ts';

interface PhoneSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  added: number;
}
const SUBSCRIPTIONS = 'push:subs';
export const getSubscriptions = ({ store }: AppContext) =>
  store.getValue<PhoneSubscription[]>(SUBSCRIPTIONS) ?? [];
const showInSettings = (context: AppContext) => {
  const count = getSubscriptions(context).length;
  if (count) {
    setIntegrationStatus(context, 'push', 'on', `${count} ${count === 1 ? 'device' : 'devices'}`);
  } else {
    setIntegrationStatus(context, 'push', 'off');
  }
};

/** Made once and kept: phones are tied to this key, a new one would silence them all. */
export function getPushKeys({ secrets }: AppContext) {
  const stored = secrets.json<{ publicKey: string; privateKey: string }>('vapid');
  if (stored?.publicKey) {
    return stored;
  }
  const made = webpush.generateVAPIDKeys();
  secrets.set('vapid', JSON.stringify(made));
  return made;
}

const isPublicPushAddress = ({ protocol, hostname }: URL) =>
  protocol === 'https:' &&
  hostname.includes('.') &&
  !/^[\d.]+$|:/.test(hostname) &&
  !/\.(local|internal|lan|home|arpa)$/i.test(hostname);
export function addSubscription(
  context: AppContext,
  { endpoint, keys }: Omit<PhoneSubscription, 'added'>,
  origin?: string,
) {
  if (!isPublicPushAddress(new URL(endpoint))) {
    throw new AppError(
      400,
      'bad_push',
      'This browser gave an address that notifications cannot be sent to.',
    );
  }
  const others = getSubscriptions(context).filter(phone => phone.endpoint !== endpoint);
  context.store.setValue(
    SUBSCRIPTIONS,
    [...others, { endpoint, keys, added: Date.now() }].slice(-20),
  );
  if (origin && /^https:\/\//.test(origin)) {
    context.store.setValue('push:origin', origin);
  }
  showInSettings(context);
}
const forgetPhones = (context: AppContext, endpoints: string[]) =>
  context.store.setValue(
    SUBSCRIPTIONS,
    getSubscriptions(context).filter(phone => !endpoints.includes(phone.endpoint)),
  );
export function removeSubscription(context: AppContext, endpoint: string) {
  forgetPhones(context, [endpoint]);
  showInSettings(context);
}

/** Public address of this app: DRESSER_URL, or else where notifications were switched on. */
export const getAppUrl = ({ store }: AppContext) =>
  (process.env.DRESSER_URL || store.getValue<string>('push:origin') || '').replace(/\/+$/, '');

/** The address of a phone's push service comes from the browser, so it may only lead to the public internet. */
const agent = new Agent({ lookup: lookupPublicAddress });
/** Send to every phone. A phone that is no longer registered is forgotten. */
export async function sendToPhones(
  context: AppContext,
  message: { key: string; payload: string; ttl: number },
) {
  const phones = getSubscriptions(context);
  let sent = 0;
  let failed = 0;
  let problem = '';
  const gone: string[] = [];
  if (!phones.length) {
    return { sent, failed, gone: 0 };
  }
  const address = getAppUrl(context);
  const options = {
    vapidDetails: {
      subject: /^https:\/\/(?!localhost)/.test(address) ? address : 'mailto:dresser@example.com',
      ...getPushKeys(context),
    },
    TTL: message.ttl,
    topic: createHash('sha256').update(message.key).digest('base64url').slice(0, 32),
    urgency: 'normal' as const,
    timeout: 10_000,
    agent,
  };
  await Promise.all(
    phones.map(async ({ endpoint, keys }) => {
      try {
        await webpush.sendNotification({ endpoint, keys }, message.payload, options);
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number } | undefined)?.statusCode;
        if (status === 404 || status === 410) {
          gone.push(endpoint);
          return;
        }
        failed++;
        problem = status
          ? `The push service answered ${status}.`
          : 'The push service could not be reached.';
      }
    }),
  );
  if (gone.length) {
    forgetPhones(context, gone);
  }
  if (problem && !sent) {
    setIntegrationStatus(context, 'push', 'error', problem);
  } else {
    showInSettings(context);
  }
  return { sent, failed, gone: gone.length };
}
