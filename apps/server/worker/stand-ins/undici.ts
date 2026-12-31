import { Readable } from 'node:stream';

export class Agent {
  compose() {
    return this;
  }
}

export const interceptors = { decompress: () => undefined };
export const fetch = globalThis.fetch.bind(globalThis);
export type RequestInit = globalThis.RequestInit;

export async function request(url: URL, { signal, headers, method, body }: any) {
  const answer = await globalThis.fetch(url, { signal, headers, method, body, redirect: 'manual' });
  const got: Record<string, unknown> = Object.fromEntries(answer.headers);
  got['set-cookie'] = answer.headers.getSetCookie();

  return {
    statusCode: answer.status,
    headers: got,
    body: answer.body ? Readable.fromWeb(answer.body as any) : Readable.from([]),
  };
}
