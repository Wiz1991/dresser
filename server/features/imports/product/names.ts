import { capitalise } from '../../../../domain/clothes/names.ts';

const NOT_A_NAME =
  /^(?:men|women|mens|womens|men's|women's|unisex|kids|damen|herren|homme|femme|official.*|buy online|sale|new)$/i;

const flattenText = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]/gu, '');

export function cleanProductName(
  name: string,
  brand?: string,
  shop?: string,
  colour?: string,
): string {
  let tidied = getFirstRealPart(name, brand, shop, colour);

  for (const known of [brand, shop]) {
    const isInFront = known && tidied.toLowerCase().startsWith(known.toLowerCase() + ' ');
    if (isInFront && tidied.length > known.length + 3) {
      tidied = tidied.slice(known.length).trim();
    }
  }

  tidied = tidied
    .replace(/^(?:wo)?men[’']?s\s+/i, '')
    .replace(/\s+(?:wo)?men[’']?s\s+shoes?$/i, '')
    .replace(/\s+(?:wo)?men[’']s\s+/i, ' ')
    .replace(/\s+in\s+(?:the\s+)?colou?r\s+.*$/i, '');

  if (colour && tidied.toLowerCase().endsWith(' in ' + colour.toLowerCase())) {
    tidied = tidied.slice(0, -colour.length - 4);
  }

  return capitalise(isShouted(tidied) ? toSentenceCase(tidied) : tidied).slice(0, 120);
}

function getFirstRealPart(name: string, brand?: string, shop?: string, colour?: string) {
  const flattenAll = (words: (string | undefined)[]) =>
    words.filter(word => !!word).map(word => flattenText(word!));
  const known = flattenAll([brand, shop, colour]);
  const mayHaveCountryBehind = flattenAll([brand, shop]);

  const isNoise = (part: string) => {
    const flat = flattenText(part);

    return (
      known.includes(flat) ||
      mayHaveCountryBehind.some(
        word => word.length > 1 && flat.startsWith(word) && flat.length < word.length + 14,
      ) ||
      NOT_A_NAME.test(part.trim())
    );
  };

  const parts = name.split(/\s+[|–—·•-]\s+|\s*\|\s*/).filter(part => part.trim() && !isNoise(part));
  return (parts[0] ?? name).trim();
}

const isShouted = (text: string) => text === text.toUpperCase() && /[A-Z]{4}/.test(text);
const toSentenceCase = (text: string) => text.toLowerCase().replace(/\bt-shirt/g, 'T-shirt');

export const cleanColourName = (colour: string) => {
  const words = colour
    .replace(/^\d{1,3}\s*[-–]?\s*(?=\p{L})/u, '')
    .split(/\s*\/\s*/)
    .slice(0, 2)
    .join(' and ')
    .replace(/\s+/g, ' ')
    .trim();

  const isOneCase = words === words.toUpperCase() || words === words.toLowerCase();
  return capitalise(isOneCase || /\s[A-Z]/.test(words) ? words.toLowerCase() : words).slice(0, 40);
};
