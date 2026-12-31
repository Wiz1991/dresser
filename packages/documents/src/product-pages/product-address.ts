import { parseWebUrl } from '@komoda/domain/web-address.ts';
import { getShopByUrl } from './shops.ts';

const INDITEX = ['Zara', 'Massimo Dutti', 'Pull&Bear', 'Bershka', 'Stradivarius'];

const CODES = [
  /(?:productpage\.|-|_)(\d{10})(?:\.html|\/|$)/,
  /\/(\d{10})(?:\/|$)/,
  /\/([A-Z]{2}\d{4}-\d{3}|\d{6}-\d{3})(?:\/|$)/,
  /\/prd\/(\d{6,10})/,
];

export function getCodeFromUrl(address: string): string | undefined {
  if (!URL.canParse(address)) {
    return;
  }

  const { pathname, hostname } = new URL(address);
  const shop = getShopByUrl(hostname).name;
  const inditex = /-p\d?(\d{4})(\d{3})\.html/.exec(pathname);
  if (inditex && INDITEX.includes(shop)) {
    return `${inditex[1]}/${inditex[2]}`;
  }

  const uniqlo = /\/E?(\d{6})(?:-\d{3})?(?:\/|$)/.exec(pathname);
  if (uniqlo && shop === 'Uniqlo') {
    return uniqlo[1];
  }

  for (const pattern of CODES) {
    const match = pattern.exec(pathname);
    if (match) {
      return match[1];
    }
  }

  const adidas = /\/([A-Z]{2}\d{4})\.html/.exec(pathname);
  return adidas && shop === 'Adidas' ? adidas[1] : undefined;
}

const TRACKING =
  /^(?:utm_.*|gclid|gbraid|wbraid|fbclid|msclkid|dclid|ttclid|igshid|mc_[ce]id|_ga|_gl|cmpid|cm_mmc|ref|ref_|referrer|affid|aff_.*|awc|irclickid|clickref|ranmid|raneaid|ransiteid|srsltid|yclid|_kx|_hs.*|trk.*)$/i;

export function removeTrackingParameters(address: string): string {
  const url = parseWebUrl(address);

  for (const field of [...url.searchParams.keys()]) {
    if (TRACKING.test(field)) {
      url.searchParams.delete(field);
    }
  }

  url.username = '';
  url.password = '';
  return url.href;
}

export const isWebAddress = (text: string) => /^https?:\/\//i.test(text);
