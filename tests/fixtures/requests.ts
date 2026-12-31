import type { State } from '@komoda/domain/types.ts';
import type { AppContext } from '@komoda/server/context.ts';
import type { InjectOptions } from 'fastify';

export interface RequestOptions {
  headers?: Record<string, string>;
  ip?: string;
}

export interface Reply {
  status: number;
  body: any;
  text: string;
  headers: Record<string, unknown>;
  cookies: string[];
}

export async function send(
  server: AppContext,
  method: string,
  url: string,
  options: RequestOptions & { body?: unknown } = {},
): Promise<Reply> {
  const response = await server.app.inject({
    method: method as InjectOptions['method'],
    url,
    remoteAddress: options.ip,
    headers: { 'x-dresser': '1', ...options.headers },
    ...(options.body !== undefined && { payload: options.body as InjectOptions['payload'] }),
  });

  return {
    status: response.statusCode,
    body: jsonOrNull(response.body),
    text: response.body,
    headers: response.headers,
    cookies: [response.headers['set-cookie'] ?? []].flat(),
  };
}

function jsonOrNull(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export type Client = ReturnType<typeof clientWith>;

export function clientWith(cookie: string, server: () => AppContext) {
  const request = (method: string, url: string, body?: unknown, options: RequestOptions = {}) =>
    send(server(), method, url, {
      ...options,
      body,
      headers: { ...(cookie && { cookie }), ...options.headers },
    });

  return {
    cookie,
    request,
    get: (url: string, options?: RequestOptions) => request('GET', url, undefined, options),
    post: (url: string, body?: unknown, options?: RequestOptions) =>
      request('POST', url, body, options),
    patch: (url: string, body: unknown) => request('PATCH', url, body),
    delete: (url: string, body?: unknown) => request('DELETE', url, body),
    state: async (): Promise<State> => (await request('GET', '/api/state')).body,
  };
}

export const cookieIn = (line: string) => line.split(';')[0];
