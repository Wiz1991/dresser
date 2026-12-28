// What shop words mean: the kind of garment, its colour, fibres, care, size and price, read from names and text in English, German, French, Spanish and Italian, and names and colours in Polish. No network, no model.
// Each subject has a file of its own beside this one. Others import from here.

import { capitalise } from '../../../domain/clothes/names.ts';
import type { Item } from '../../../domain/types.ts';
import { findColour, getColourHex } from './colour-words.ts';
import { findPattern, findTexture } from './fabric-words.ts';
import { findType } from './kind-words.ts';

const FOR_RAIN = /waterproof|water-?repellent|gore-?tex|wasserdicht|imperméable/i;
const FOR_SPORT =
  /\b(?:running|training|gym|workout|sports?|yoga|cycling|football|tennis|dri-?fit|aeroready)\b/i;

/** Everything a name and a colour word say about a garment. Only facts the words state; the shade is a stand-in until there is a picture. */
export function parseGarmentWords(name: string, colour?: string | null): Partial<Item> {
  const type = findType(name);
  const colourName = colour?.trim() || findColour(name);
  const hex = colourName ? getColourHex(colourName) : null;
  const words = `${name} ${colour ?? ''}`;
  return {
    ...(type && { type }),
    ...(colourName && { colour: tidyColour(colourName) }),
    ...(hex && { hex }),
    pattern: findPattern(words),
    texture: findTexture(words, type),
    ...((type === 'shell' || FOR_RAIN.test(name)) && { rain: true }),
    ...(FOR_SPORT.test(name) && { sport: true }),
  };
}

/** "NAVY" and "navy" become "Navy". A name with capitals of its own stays as the shop writes it. */
function tidyColour(colour: string) {
  const isOneCase = colour.toLowerCase() === colour || colour.toUpperCase() === colour;
  return capitalise(isOneCase ? colour.toLowerCase() : colour);
}
