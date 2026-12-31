import { lookup as resolve } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { AppError } from '@komoda/domain/app-error.ts';
import { getCurrentUserId, OWNER } from '../current-user.ts';
import { getSignInWay } from '../features/session/sign-in-way.ts';

const reserved = new BlockList();

for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  reserved.addSubnet(network, prefix);
}

const globalUnicast = new BlockList();
globalUnicast.addSubnet('2000::', 3, 'ipv6');

for (const [network, prefix] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const) {
  reserved.addSubnet(network, prefix, 'ipv6');
}

export function isPublic(ip: string) {
  const hasZone = ip.includes('%');

  switch (isIP(ip.split('%')[0])) {
    case 4:
      return !reserved.check(ip);
    case 6:
      return !hasZone && globalUnicast.check(ip, 'ipv6') && !reserved.check(ip, 'ipv6');
    default:
      return false;
  }
}

export const isPrivateAllowed = () =>
  /^(?:1|only)$/.test(process.env.DRESSER_ALLOW_PRIVATE_FETCH ?? '');

export const isHomeNetworkAllowed = () => getCurrentUserId() === OWNER || getSignInWay() === 'none';

const isPrivateOnly = () => process.env.DRESSER_ALLOW_PRIVATE_FETCH === 'only';

const LOCAL_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa)$/i;

export const isLocalName = (name: string) =>
  LOCAL_NAME.test(name.replace(/\.$/, '')) || !name.includes('.');

const createNotFoundError = (host: string) =>
  new AppError(502, 'unreachable', `Couldn’t find ${host}.`);

const isPrivate = () =>
  new AppError(
    400,
    'private_url',
    'This address is on a private network, so Komoda didn’t open it.',
  );

interface Address {
  address: string;
  family: number;
}

export async function getPublicAddresses(hostname: string): Promise<Address[]> {
  const host = hostname.replace(/^\[|\]$/g, '');
  const family = isIP(host);
  if (isPrivateOnly() && host !== 'localhost' && (!family || isPublic(host))) {
    throw createNotFoundError(host);
  }

  if (family) {
    if (!isPrivateAllowed() && !isPublic(host)) {
      throw isPrivate();
    }

    return [{ address: host, family }];
  }

  if (!isPrivateAllowed() && isLocalName(host)) {
    throw isPrivate();
  }

  let found: Address[];

  try {
    found = await resolve(host, { all: true, verbatim: false });
  } catch {
    throw createNotFoundError(host);
  }

  if (!found.length || (!isPrivateAllowed() && found.some(one => !isPublic(one.address)))) {
    throw isPrivate();
  }

  return found;
}

type LookupCallback = (error: any, address?: any, family?: number) => void;

function answerLookup(found: Address[], options: any, callback: LookupCallback) {
  if (typeof options === 'object' && options.all) {
    callback(null, found);
  } else {
    callback(null, found[0].address, found[0].family);
  }
}

export const lookupPublicAddress = (host: string, options: any, callback: LookupCallback) => {
  getPublicAddresses(host).then(found => answerLookup(found, options, callback), callback);
};

const NETWORK_PARTS = 4;

export function getNetwork(ip: string) {
  if (isIP(ip) !== 6 || ip.includes('.')) {
    return ip;
  }

  const [start, end = ''] = ip.split('::').map(half => half.split(':').filter(Boolean));
  const zeros = Array(8 - start.length - end.length).fill('0');
  return [...start, ...zeros, ...end].slice(0, NETWORK_PARTS).join(':');
}
