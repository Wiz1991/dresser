const JUNK =
  /(?:^|[/_.-])(?:pixel|track(?:ing|er)?|beacon|open|spacer|blank|transparent|logo|logos|icon|icons|sprite|badge|social|facebook|instagram|twitter|tiktok|youtube|pinterest|app-?store|google-?play|banner|header|footer|visa|mastercard|paypal|klarna)(?:[/_.-]|$)|1x1|\.gif(?:\?|$)|\.svg(?:\?|$)/i;

export function isPictureUrl(address: string) {
  if (!URL.canParse(address)) {
    return false;
  }

  const { protocol, pathname } = new URL(address);
  return /^https?:$/.test(protocol) && !JUNK.test(pathname) && address.length < 1500;
}

export function getLargerPictureUrls(address: string): string[] {
  const url = new URL(address);
  if (url.hostname === 'images.asos-media.com' && !url.search) {
    return [`${url.href}?$n_1280w$&wid=1125&fit=constrain`, address];
  }
  if (url.hostname === 'static.nike.com' && url.pathname.includes('/t_default/')) {
    return [url.href.replace('/t_default/', '/t_PDP_1728_v1/'), address];
  }

  let isChanged = false;

  for (const field of [...url.searchParams.keys()]) {
    const isWidth = /^(?:w|width|wid|imwidth|sw|imw)$/i.test(field);

    if (isWidth && Number(url.searchParams.get(field)) < 1000) {
      url.searchParams.set(field, '1200');
      isChanged = true;
    } else if (/^(?:h|height|hei|sh|imh)$/i.test(field)) {
      url.searchParams.delete(field);
      isChanged = true;
    }
  }

  const largerPath = url.pathname
    .replace(/\/w\/\d{2,3}\//, '/w/1126/')
    .replace(/_(?:\d{2,3}x\d{0,3}|small|medium|thumb|compact)(?=\.(?:jpe?g|png|webp)$)/i, '');

  if (largerPath !== url.pathname) {
    url.pathname = largerPath;
    isChanged = true;
  }

  return isChanged ? [url.href, address] : [address];
}
