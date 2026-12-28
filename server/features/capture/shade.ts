// Brings a colour that was measured on a picture and the name it has on a label or in a shop together.

import { hexToLab } from '../../../domain/clothes/lab.ts';
import { getColourHex } from '../wardrobe/colour-words.ts';
import { getColourDifference } from './colour-space.ts';

/** Shop pictures often show a whole outfit, so the measured colour counts only when it fits the colour the shop or the person names. */
export function chooseShade(
  named: string | undefined,
  seen: { hex: string; name: string },
): { hex: string; fits: boolean } {
  const h = named ? getColourHex(named) : null;
  if (!h) {
    return { hex: seen.hex, fits: true };
  }
  const d = getColourDifference(hexToLab(h), hexToLab(seen.hex));
  const word = named!
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .some(w => w.length > 2 && !/^(?:dark|light|pale|deep|and)$/.test(w) && seen.name.includes(w));
  return d < (word ? 26 : 14) ? { hex: seen.hex, fits: true } : { hex: h, fits: false };
}

/** Names of one colour differ from shop to shop, "Olive" and "Olive night". Above this they are two colours. */
const OTHER_COLOUR = 25;
/** False when the page shows the product in another colour. Null when a name says nothing. */
export function isSameColour(requested?: string, shown?: string): boolean | null {
  const [a, b] = [requested, shown].map(name => name && getColourHex(name));
  if (requested && requested.toLowerCase() === shown?.toLowerCase()) {
    return true;
  }
  return a && b ? getColourDifference(hexToLab(a), hexToLab(b)) < OTHER_COLOUR : null;
}
