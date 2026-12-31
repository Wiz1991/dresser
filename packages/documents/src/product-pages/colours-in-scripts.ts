import { cleanColourName } from './names.ts';
import { findField, getPictureUrls, listOf, type PageNode, toText } from './page-values.ts';

interface ListedColour {
  name: string;
  codes: string[];
  image?: string;
}

export const getColours = (product: PageNode, url: string): ListedColour[] =>
  listOf<any>(product[findField(product, /^colou?rs$/i) ?? '']).flatMap(colour => {
    const name = toText(colour?.name ?? colour?.displayName ?? colour?.label);
    if (!name) {
      return [];
    }

    const codes = [colour?.displayCode, colour?.code, colour?.id].filter(Boolean).map(String);
    const image =
      getPictureOfColour(product.images, codes, url) ??
      getPictureUrls(colour.image ?? colour.mainImage, url)[0];

    return [{ name: cleanColourName(name), codes, image }];
  });

function getPictureOfColour(
  images: any,
  codes: string[],
  url: string,
  depth = 0,
): string | undefined {
  if (!images || typeof images !== 'object' || depth > 2 || Array.isArray(images)) {
    return;
  }

  for (const code of codes) {
    const picture = images[code];

    if (picture) {
      const address =
        typeof picture === 'string' ? picture : (picture.image ?? picture.url ?? picture.src);
      const [found] = getPictureUrls(address, url);
      if (found && !/chip|swatch/i.test(found)) {
        return found;
      }
    }
  }

  for (const inner of Object.values(images)) {
    const found = getPictureOfColour(inner, codes, url, depth + 1);
    if (found) {
      return found;
    }
  }
}

export function getColourFromUrl(colours: ListedColour[], url: string) {
  const asked = [...new URL(url).searchParams]
    .filter(([field]) => /colou?r/i.test(field))
    .map(([, value]) => value);
  const isAsked = (code: string) =>
    asked.includes(code) || asked.includes(code.replace(/^COL/, ''));

  return (
    colours.find(({ codes }) => codes.some(isAsked)) ??
    (colours.length === 1 ? colours[0] : undefined)
  );
}

export function getColourPictures(product: PageNode, url: string) {
  const field = findField(product, /^(?:images?|media|gallery|pictures)$/i);
  if (!field) {
    return [];
  }

  const addresses = listOf(product[field]).map((image: any) =>
    typeof image === 'string'
      ? image
      : (image?.url ?? image?.src ?? image?.baseUrl ?? image?.image),
  );

  return getPictureUrls(addresses, url);
}
