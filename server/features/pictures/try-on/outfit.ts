import { AppError } from '../../../../domain/app-error.ts';
import { createItem } from '../../../../domain/clothes/item-from.ts';
import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { getKindName } from '../../../../domain/clothes/names.ts';
import type { Deal, Item, TryOn } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { parseGarmentWords } from '../../wardrobe/garment-words.ts';
import { toPlainText } from '../plain-text.ts';

const INTIMATE =
  /\b(bikini|swim\w*|lingerie|bra|bralette|briefs?|boxers?|panties|knickers|thong|underwear|negligee|corset|babydoll)\b/i;

const isIntimate = ({ type, name, tags }: Item) =>
  type === 'swimwear' || INTIMATE.test(`${name} ${tags?.join(' ') ?? ''}`);

const ONE_OF_EACH = [
  ['bottom', 'two bottoms'],
  ['shoes', 'two pairs of shoes'],
  ['full', 'two dresses'],
] as const;

export function getRefusal(items: Item[]): AppError | null {
  if (items.some(isIntimate)) {
    return new AppError(422, 'not_tried', 'Underwear and swimwear cannot be tried on.');
  }

  const countIn = (place: string) => items.filter(item => getSlot(item) === place).length;

  for (const [place, words] of ONE_OF_EACH) {
    if (countIn(place) > 1) {
      return new AppError(422, 'clash', `That is ${words} at once. Pick one.`);
    }
  }

  if (countIn('full') && countIn('bottom')) {
    return new AppError(422, 'clash', 'A dress and a bottom do not go together here. Pick one.');
  }

  const bare = items.find(item => !getGarmentPicture(item));
  if (!bare) {
    return null;
  }

  const name = toPlainText(bare.name).toLowerCase() || getKindName(bare);

  return new AppError(
    422,
    'no_picture',
    `There is no photo of the ${name} yet. Add one first: a drawing is not enough to try on.`,
  );
}

export function getGarmentPicture({ photos }: Item): { id: string; plain: boolean } | null {
  const { cut, shop, flat, front } = photos ?? {};
  if (cut) {
    return { id: cut, plain: true };
  }
  if (shop) {
    return { id: shop, plain: false };
  }
  if (flat) {
    return { id: flat, plain: true };
  }

  return front ? { id: front, plain: false } : null;
}

const ORDER = ['base', 'bottom', 'full', 'top', 'mid', 'outer', 'shoes', 'extra'];

export const getLayers = (items: Item[]) =>
  [...items].sort((a, b) => ORDER.indexOf(getSlot(a)) - ORDER.indexOf(getSlot(b)));

export const findItem = (find: Deal): Item =>
  createItem(
    {
      name: find.title,
      hex: '#808080',
      size: find.size ?? '',
      ...parseGarmentWords(find.title),
      ...find.item,
      id: find.id,
      photos: find.image ? { shop: find.image } : {},
    },
    find.checked,
  );

export function getWornItems(
  { store }: AppContext,
  { ids, deal }: Pick<TryOn, 'ids' | 'deal'>,
): Item[] {
  if (!deal) {
    return getLayers(ids.map(id => store.getOrFail('item', id)));
  }

  const own = ids.flatMap(id => store.get('item', id) ?? []);
  return getLayers([...own, findItem(store.getOrFail('deal', deal))]);
}
