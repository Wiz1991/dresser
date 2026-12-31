import type { Req } from '../../context.ts';

export const isHttps = (request: Req) =>
  request.protocol === 'https' || /^https:/i.test(request.headers.origin ?? '');

export const getOrigin = (request: Req) =>
  `${isHttps(request) ? 'https' : 'http'}://${request.host}`;

export function getHeaders(request: Req): Headers {
  const headers = new Headers();

  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) {
      continue;
    }

    for (const one of [value].flat()) {
      headers.append(name, one);
    }
  }

  return headers;
}

export const getSessionCookies = (request: Req, headers: Headers) =>
  headers.getSetCookie().map(cookie => (isHttps(request) ? cookie + '; Secure' : cookie));
