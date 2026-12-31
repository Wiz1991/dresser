import { isValidEan } from '@komoda/garment-images/codes.ts';

export interface ProductLink {
  ean: string;
  site?: string;
  batch?: string;
  url: string;
}

const LONG_ENDING = /^(?:com?|org|net)\.[a-z]{2}$/;

function getSite(hostname: string): string | undefined {
  const words = hostname.toLowerCase().split('.');
  const ending = LONG_ENDING.test(words.slice(-2).join('.')) ? 2 : 1;
  const site = words.slice(-ending - 1).join('.');
  return site === 'gs1.org' ? undefined : site;
}

export function parseProductLink(text: string): ProductLink | null {
  const address = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
  if (!address || !URL.canParse(address)) {
    return null;
  }

  const url = new URL(address);
  const number = /\/(?:01|gtin)\/(\d{8}|\d{12,14})(?=\/|$)/i.exec(url.pathname)?.[1];
  if (!number || !isValidEan(number)) {
    return null;
  }

  const site = getSite(url.hostname);
  const batch = /\/10\/([^/]+)/.exec(url.pathname)?.[1];

  return {
    ean: number.replace(/^0(?=\d{13}$)/, ''),
    ...(site && { site }),
    ...(batch && { batch }),
    url: address,
  };
}
