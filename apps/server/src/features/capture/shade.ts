import { hexToLab } from '@komoda/domain/clothes/lab.ts';
import { getColourHex } from '@komoda/domain/words/colour-words.ts';
import { getColourDifference } from '@komoda/garment-images/colour-space.ts';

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

const OTHER_COLOUR = 25;

export function isSameColour(requested?: string, shown?: string): boolean | null {
  const [a, b] = [requested, shown].map(name => name && getColourHex(name));

  if (requested && requested.toLowerCase() === shown?.toLowerCase()) {
    return true;
  }

  return a && b ? getColourDifference(hexToLab(a), hexToLab(b)) < OTHER_COLOUR : null;
}
