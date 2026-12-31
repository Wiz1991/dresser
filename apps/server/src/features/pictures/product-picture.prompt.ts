import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { getKindName } from '@komoda/domain/clothes/names.ts';
import type { Item } from '@komoda/domain/types.ts';
import { PATTERN } from './garment-name.ts';
import { getBackgroundColour } from './ground.ts';
import { toPlainText } from './plain-text.ts';

export interface References {
  closeup?: number;
  back?: number;
  details?: string[];
  mistakes?: string[];
}

function getLayout(item: Item): string {
  if (getSlot(item) === 'shoes') {
    return 'the pair side by side, seen from the same angle as in picture 1';
  }
  if (item.type === 'bag') {
    return 'standing upright, seen straight from the front';
  }

  return 'freshly steamed and laid flat with a little natural volume, front up, seen straight from above, straight and symmetrical, closed the way it is made to close, sleeves or legs straight and relaxed';
}

function describeReferences({ closeup, back }: References): string {
  const lines = ['Picture 1 is the reference photo.'];

  if (closeup) {
    lines.push(`Picture ${closeup} is a close-up of its cloth: use it only for the weave.`);
  }
  if (back) {
    lines.push(`Picture ${back} shows its back: use it only to understand it, never show it.`);
  }

  return lines.join(' ');
}

export function buildProductPicturePrompt(item: Item, references: References = {}): string {
  const kind = `${PATTERN[item.pattern] ?? ''}${getKindName(item)}`;
  const mistakes = (references.mistakes ?? []).map(mistake => toPlainText(mistake, 120));

  return [
    describeReferences(references),
    `A product photo for the web shop of a fashion brand, of the ${kind} in the reference photo: the same physical garment, now ${getLayout(item)}, whole garment in frame with an even margin, on an empty, perfectly even ground of colour ${getBackgroundColour(item.hex)}.`,
    "Light it evenly with soft neutral daylight, so that it throws no shadow on the ground. Shadows, glare and colour casts in the reference are the room's light, not the garment: cloth that lies in shadow there has the same colour as the same cloth in the light.",
    'Keep the exact colour, the weave, knit or pile and its scale, the cut and proportions, and every detail of it, however small, in the same number, size and place. Copy every print, stripe, check, logo and word exactly, same size, same position. Signs of wear stay, creases from folding, lying or packing go. Where the photo does not show a part, continue the garment plainly: no added pocket, cuff, label, logo or word.',
    'Show only the garment, without hanger, person or props. When somebody wears it in the reference, show it taken off, without a body shape in it and without their other clothes.',
    ...(references.details?.length ? [`It has: ${references.details.join('; ')}.`] : []),
    ...(mistakes.length
      ? [`An earlier version got this wrong, so take special care of it: ${mistakes.join('; ')}.`]
      : []),
  ].join('\n');
}
