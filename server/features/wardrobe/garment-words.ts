import { capitalise } from '../../../domain/clothes/names.ts';
import type { Item } from '../../../domain/types.ts';
import { findColour, getColourHex } from './colour-words.ts';
import { findPattern, findTexture } from './fabric-words.ts';
import { findType } from './kind-words.ts';

const FOR_RAIN = /waterproof|water-?repellent|gore-?tex|wasserdicht|imperméable/i;

const FOR_SPORT =
  /\b(?:running|training|gym|workout|sports?|yoga|cycling|football|tennis|dri-?fit|aeroready)\b/i;

export function parseGarmentWords(name: string, colour?: string | null): Partial<Item> {
  const type = findType(name);
  const colourName = colour?.trim() || findColour(name);
  const hex = colourName ? getColourHex(colourName) : null;
  const words = `${name} ${colour ?? ''}`;

  return {
    ...(type && { type }),
    ...(colourName && { colour: cleanColour(colourName) }),
    ...(hex && { hex }),
    pattern: findPattern(words),
    texture: findTexture(words, type),
    ...((type === 'shell' || FOR_RAIN.test(name)) && { rain: true }),
    ...(FOR_SPORT.test(name) && { sport: true }),
  };
}

function cleanColour(colour: string) {
  const isOneCase = colour.toLowerCase() === colour || colour.toUpperCase() === colour;
  return capitalise(isOneCase ? colour.toLowerCase() : colour);
}
