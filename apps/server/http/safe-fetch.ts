import type { Readable } from 'node:stream';
import { AppError } from '@komoda/domain/app-error.ts';
import { CookieJar } from 'tough-cookie';
import { Agent, fetch, interceptors, type RequestInit, request } from 'undici';
import { decodeUrl } from './decode-url.ts';
import {
  getPublicAddresses,
  isHomeNetworkAllowed,
  lookupPublicAddress,
} from './network-address.ts';

export interface Fetched {
  status: number;
  type: string;
  body: Buffer;
  url: string;
}

interface FetchOptions {
  max?: number;
  timeout?: number;
  accept?: string;
  headers?: Record<string, string>;
}

interface Answer {
  status: number;
  type: string;
  body: Buffer;
  location?: string;
  cookies: string[];
}

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36 Dresser/1.0';

const ACCEPT =
  'text/html,application/xhtml+xml,application/json;q=0.9,image/webp,image/*;q=0.8,*/*;q=0.7';

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT = 15_000;
const MAX_REQUESTS = 7;

export function parseWebUrl(raw: string): URL {
  let url: URL;

  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError(400, 'bad_url', 'This isn’t a web address.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError(400, 'bad_url', 'Only http and https addresses can be opened.');
  }

  url.hash = '';
  return url;
}

export async function safeFetch(address: string, options: FetchOptions = {}): Promise<Fetched> {
  const stop = AbortSignal.timeout(options.timeout ?? TIMEOUT);
  const cookies = new CookieJar();
  let url = parseWebUrl(address);
  const firstOrigin = url.origin;
  const authorization = getBasicAuth(url);

  try {
    for (let turn = 0; turn < MAX_REQUESTS; turn++) {
      url.username = '';
      url.password = '';
      const cookie = await cookies.getCookieString(url.href);

      const answer = await fetchOnce(url, stop, options.max ?? MAX_BYTES, {
        'user-agent': USER_AGENT,
        accept: options.accept ?? ACCEPT,
        'accept-language': 'en-GB,en;q=0.9',
        'accept-encoding': 'gzip, deflate, br, zstd',
        ...(url.origin === firstOrigin && {
          ...options.headers,
          ...(authorization && { authorization }),
        }),
        ...(cookie && { cookie }),
      });

      for (const each of answer.cookies) {
        await cookies.setCookie(each, url.href, { ignoreError: true });
      }

      if (!answer.location) {
        return { status: answer.status, type: answer.type, body: answer.body, url: url.href };
      }

      url = parseWebUrl(new URL(answer.location, url).href);
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (stop.aborted) {
      throw new AppError(504, 'timeout', `${url.host} took too long to answer.`);
    }

    throw new AppError(502, 'unreachable', `Couldn’t reach ${url.host}.`);
  }

  throw new AppError(502, 'unreachable', `${url.host} redirected too many times.`);
}

export function decodePage({ body, type }: Fetched) {
  const start = body.subarray(0, 2000).toString('latin1');
  const charset = /charset=\s*["']?([\w-]+)/i.exec(`${type} ${start}`)?.[1];

  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return body.toString('utf8');
  }
}

function getBasicAuth(url: URL) {
  if (!url.username) {
    return undefined;
  }

  const signIn = `${decodeUrl(url.username)}:${decodeUrl(url.password)}`;
  return 'Basic ' + Buffer.from(signIn).toString('base64');
}

const publicOnly = new Agent({
  allowH2: false,
  connect: { lookup: lookupPublicAddress },
  pipelining: 0,
}).compose(interceptors.decompress({ skipErrorResponses: false, skipStatusCodes: [204, 304] }));

export async function sendTo(address: URL, options: RequestInit) {
  if (isHomeNetworkAllowed()) {
    return fetch(address, options);
  }

  await getPublicAddresses(address.hostname);
  return fetch(address, { ...options, dispatcher: publicOnly });
}

async function fetchOnce(
  url: URL,
  signal: AbortSignal,
  max: number,
  headers: Record<string, string>,
): Promise<Answer> {
  await getPublicAddresses(url.hostname);

  const {
    statusCode: status,
    headers: got,
    body,
  } = await request(url, { dispatcher: publicOnly, signal, headers });

  const answer = {
    status,
    type: String(got['content-type'] ?? ''),
    cookies: [got['set-cookie'] ?? []].flat(),
  };

  if (status >= 300 && status < 400 && got.location) {
    body.destroy().on('error', () => {});
    return { ...answer, body: Buffer.alloc(0), location: String(got.location) };
  }

  return { ...answer, body: await readBody(body, max, Number(got['content-length'] ?? 0)) };
}

async function readBody(body: Readable, max: number, announced: number) {
  const chunks: Buffer[] = [];
  let bytes = announced;

  if (bytes <= max) {
    bytes = 0;

    for await (const chunk of body) {
      bytes += chunk.length;

      if (bytes > max) {
        break;
      }

      chunks.push(chunk);
    }
  }

  if (bytes > max) {
    body.destroy();
    throw new AppError(413, 'too_big', 'This page or picture is too big to read.');
  }

  return Buffer.concat(chunks);
}
