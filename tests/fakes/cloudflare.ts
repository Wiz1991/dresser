import http from 'node:http';
import type { AddressInfo } from 'node:net';

export const HUMAN = 'a-person';

export interface SentMail {
  to: string;
  from: { address: string; name: string };
  subject: string;
  text: string;
  html: string;
}

export async function startFakeCloudflare() {
  const mails: SentMail[] = [];
  const calls: { path: string; authorization?: string }[] = [];
  const state = { isDown: false };

  const server = http.createServer(async (request, response) => {
    let body = '';

    for await (const chunk of request) {
      body += chunk;
    }

    const send = (status: number, answer: object) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    };

    const path = request.url!;

    if (path === '/mails') {
      send(200, mails);
      return;
    }

    calls.push({ path, authorization: request.headers.authorization });

    if (path === '/siteverify') {
      send(200, { success: JSON.parse(body).response === HUMAN, 'error-codes': [] });
      return;
    }

    if (state.isDown) {
      const errors = [{ code: 10004, message: 'email.sending.error.throttled' }];
      send(429, { success: false, errors, result: null });
      return;
    }

    mails.push(JSON.parse(body));
    send(200, { success: true, errors: [], result: { message_id: '<1@komoda.test>' } });
  });

  await new Promise<void>(ready => {
    server.listen(0, '127.0.0.1', ready);
  });

  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    env: { CLOUDFLARE_BASE_URL: url, TURNSTILE_VERIFY_URL: `${url}/siteverify` },
    mails,
    calls,
    state,
    getCode: (email: string) => findCode(mails, email),
    close: () =>
      new Promise<void>(done => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

export const findCode = (mails: SentMail[], email: string) =>
  /^\d{6}/.exec(mails.findLast(mail => mail.to === email)?.subject ?? '')?.[0];
