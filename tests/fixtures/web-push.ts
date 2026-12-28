import { createECDH, randomBytes } from 'node:crypto';
import { beforeEach, vi } from 'vitest';
import type { PushSubscription, RequestOptions } from 'web-push';

interface Push {
  endpoint: string;
  body: any;
}

export const pushService = {
  sent: [] as Push[],
  failing: {} as Record<string, number>,
};

beforeEach(() => {
  pushService.sent = [];
  pushService.failing = {};
});

export async function webPushWithoutSending() {
  const real = await vi.importActual<typeof import('web-push')>('web-push');

  const sendNotification = async (
    phone: PushSubscription,
    payload: string,
    options: RequestOptions,
  ) => {
    real.generateRequestDetails(phone, payload, options);
    const status = pushService.failing[phone.endpoint];
    if (status) {
      throw Object.assign(new Error('no'), { statusCode: status });
    }

    pushService.sent.push({ endpoint: phone.endpoint, body: JSON.parse(payload) });
    return { statusCode: 201, body: '', headers: {} };
  };

  return { ...real, sendNotification };
}

export const aPhone = (number = 1) => {
  const pair = createECDH('prime256v1');
  pair.generateKeys();

  return {
    endpoint: `https://push.example.com/${number}`,
    keys: {
      p256dh: pair.getPublicKey().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
};
