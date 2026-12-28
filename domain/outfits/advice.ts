// What to say about an outfit: why it suits somebody, and how to wear it.
import { judgePiece } from '../stylist/judge.ts';
import type { Item } from '../types.ts';
import { getWantedStyle, type OutfitContext } from './context.ts';
import { getPieces, getUpperPiece, type Outfit } from './outfit.ts';
import { isWideLeg } from './score.ts';

/** What this outfit does for the person: the strongest thing the stylist has to say about one of its pieces. A colour counts only next to the face. */
export const getOutfitReason = (outfit: Outfit, { person }: OutfitContext): string | undefined =>
  person &&
  getPieces(outfit)
    .flatMap(item =>
      judgePiece(item, person).notes.filter(
        note => note.k !== 'colour' || item === getUpperPiece(outfit),
      ),
    )
    .filter(note => note.v >= 0.2 && note.k !== 'habit')
    .sort((one, other) => other.v - one.v)[0]?.text;

function shirtTip(mid: Item | undefined, isDressy: boolean) {
  if (mid && mid.type !== 'blazer') {
    return isDressy
      ? 'Collar inside the jumper, top button open'
      : 'Leave the shirt hem out under the layer';
  }
  return isDressy ? 'Tuck the shirt in, sleeves down' : 'Wear it untucked, sleeves rolled twice';
}
export function getStylingTips(outfit: Outfit, context: OutfitContext): string[] {
  if (context.occ === 'sporty') {
    return [];
  }
  const { mid, top, bottom, shoes } = outfit;
  const tips: string[] = [];
  if (top?.type === 'shirt') {
    tips.push(shirtTip(mid, getWantedStyle(context).f > 3.2));
  }
  if (mid?.type === 'overshirt') {
    tips.push('Leave the overshirt open');
  }
  if (top?.type === 'roll') {
    tips.push('Tuck the roll neck in for a clean waist');
  }
  if (bottom?.type === 'jeans' && shoes?.type === 'boot') {
    tips.push('Single cuff so the boot shows');
  }
  if (isWideLeg(bottom)) {
    tips.push('Keep the top half close to the body');
  }
  return tips.slice(0, 2);
}
