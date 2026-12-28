import { isIP } from 'node:net';
import type { Req } from '../../context.ts';
import { isLocalName, isPublic } from '../../http/network-address.ts';

const VISITOR_HEADERS = ['x-forwarded-for', 'cf-connecting-ip', 'x-real-ip', 'forwarded'];

const getAddressesIn = (header: string) =>
  header
    .split(/[,;]/)
    .map(part => part.trim().replace(/^for=/i, '').replaceAll('"', ''))
    .map(part => /^\[(.+)\]/.exec(part)?.[1] ?? part.replace(/^([\d.]+):\d+$/, '$1'));

function isFromOutside(request: Req): boolean {
  const named = VISITOR_HEADERS.flatMap(name => request.headers[name] ?? []).flatMap(
    getAddressesIn,
  );

  return [request.ip, ...named].some(address => isPublic(address.replace(/^::ffff:/i, '')));
}

const nameOf = (host: string) =>
  host
    .replace(/:\d+$/, '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase();

function isOwnName(host: string): boolean {
  const name = nameOf(host);
  const url = process.env.DRESSER_URL;

  return (
    isIP(name) > 0 ||
    isLocalName(name) ||
    name.endsWith('.ts.net') ||
    (!!url && URL.canParse(url) && nameOf(new URL(url).host) === name)
  );
}

export function getRefusalReason(request: Req): string | undefined {
  if (isFromOutside(request)) {
    return 'This Komoda has no sign-in, so it only opens on the home network.';
  }
  if (![request.host, request.headers.host ?? ''].every(isOwnName)) {
    return 'This Komoda has no sign-in and does not know this address. Set DRESSER_URL on the server to it.';
  }
}
