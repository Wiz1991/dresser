import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const got: { url?: string; headers: Record<string, unknown>; body: string }[] = [];
const servers: Server[] = [];
let address: string;

const listen = (server: Server) =>
  new Promise<string>(resolve => {
    servers.push(server);

    server.listen(0, '127.0.0.1', () =>
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`),
    );
  });

beforeAll(async () => {
  const komoda = await listen(
    createServer(async (question, answer) => {
      let body = '';

      for await (const part of question) {
        body += part;
      }

      got.push({ url: question.url, headers: question.headers, body });

      if (question.url === '/api/events') {
        answer.write('data: 1\n\n');
        return;
      }

      answer.writeHead(303, { location: '/#add', 'set-cookie': ['a=1', 'b=2'] }).end('moved');
    }),
  );

  vi.stubEnv('FORWARD_TO', komoda);
  vi.stubEnv('FORWARD_FOR', 'https://old.example.com');
  vi.stubEnv('FORWARD_KEY', 'right');
  const { forward } = await import('../../../cloudflare/home/forward.ts');
  address = await listen(createServer(forward));
});

afterAll(() => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

it('passes everything on, and says where it came from', async () => {
  const answer = await fetch(`${address}/api/items?a=1`, {
    method: 'POST',
    body: 'shirt',
    redirect: 'manual',
    headers: {
      cookie: 'session=1',
      'cf-connecting-ip': '203.0.113.7',
      'x-komoda-key': 'wrong',
      'x-komoda-address': 'https://evil.example',
      'x-forwarded-for': '198.51.100.1',
    },
  });

  expect(answer.status).toBe(303);
  expect(answer.headers.get('location')).toBe('/#add');
  expect(answer.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
  expect(await answer.text()).toBe('moved');
  const { url, body, headers } = got.at(-1)!;
  expect([url, body, headers.cookie]).toEqual(['/api/items?a=1', 'shirt', 'session=1']);
  expect(headers['x-komoda-key']).toBe('right');
  expect(headers['x-komoda-address']).toBe('https://old.example.com');
  expect(headers['x-komoda-visitor']).toBe('203.0.113.7');
  expect(headers['cf-connecting-ip']).toBeUndefined();
  expect(headers['x-forwarded-for']).toBeUndefined();
});

it('lets live updates through while they are open', async () => {
  const { body } = await fetch(`${address}/api/events`);
  const { value } = await body!.getReader().read();
  expect(new TextDecoder().decode(value)).toBe('data: 1\n\n');
});

it('never leads to another server', async () => {
  const status = await new Promise(resolve => {
    request(`${address}`, { path: '//evil.example/api/state' }, answer => {
      answer.resume();
      resolve(answer.statusCode);
    }).end();
  });

  expect(status).toBe(303);
  expect(got.at(-1)!.url).toBe('/evil.example/api/state');
});
