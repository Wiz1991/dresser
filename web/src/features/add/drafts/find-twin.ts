import { getHsl } from '../../../../../domain/clothes/colour.ts';
import { getDressiness, getSlot } from '../../../../../domain/clothes/kinds.ts';
import { getOriginalWording } from '../../../../../domain/clothes/wording.ts';
import { isSimilar } from '../../../../../domain/outfits/gaps.ts';
import type { Item } from '../../../../../domain/types.ts';
import { getColourFamily } from '../../../lib/colour.ts';

export interface Twin {
  item: Item;
  /** The same piece, not only one that looks like it. */
  sure: boolean;
}

const UNKNOWN_COLOUR = '#8a8d94';
const CLOSE_LIGHTNESS = 0.12;
const CLOSE_FORMALITY = 0.5;

/** Letters and digits only, so that spelling does not matter. */
const normalise = (text = '') => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const isSameText = (one?: string, other?: string) => {
  const text = normalise(one);
  return !!text && text === normalise(other);
};

const isNearColour = (one: Item, other: Item) =>
  Math.abs(getHsl(one.hex).l - getHsl(other.hex).l) < CLOSE_LIGHTNESS &&
  getColourFamily(one.hex) === getColourFamily(other.hex);

/** Is it in the wardrobe already? The same article number, or the same name, brand and colour, says so for certain. */
export function findTwin(found: Partial<Item>, owned: Item[]): Twin | null {
  if (!found.type) {
    return null;
  }
  const item = { ...found, comp: found.comp ?? [], hex: found.hex ?? UNKNOWN_COLOUR } as Item;
  const own = owned.filter(other => !other.sample);
  const same =
    own.find(other => isSameText(item.code, other.code)) ??
    own.find(
      other =>
        (isSameText(item.name, other.name) ||
          isSameText(getOriginalWording(item, 'name'), getOriginalWording(other, 'name'))) &&
        isSameText(item.brand, other.brand) &&
        isNearColour(other, item),
    );
  if (same) {
    return { item: same, sure: true };
  }
  if (!found.hex || getSlot(item) === 'base') {
    return null;
  }
  const alike = own.find(other => isAlike(other, item));
  return alike ? { item: alike, sure: false } : null;
}

function isAlike(owned: Item, item: Item) {
  const isOtherBrand =
    item.brand && owned.brand && normalise(item.brand) !== normalise(owned.brand);
  return (
    isSimilar(owned, item) &&
    isNearColour(owned, item) &&
    Math.abs(getDressiness(owned) - getDressiness(item)) < CLOSE_FORMALITY &&
    !isOtherBrand
  );
}
