import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { getKindName } from '@komoda/domain/clothes/names.ts';
import type { Item, Slot, State } from '@komoda/domain/types.ts';

type Kind = Pick<Item, 'type'>;

const findIn = <T extends Kind>(items: T[], ...slots: Slot[]) =>
  items.find(item => slots.includes(getSlot(item)));

function findParts<T extends Kind>(items: T[]) {
  const top = findIn(items, 'top', 'mid');
  const bottom = findIn(items, 'bottom');
  const whole = findIn(items, 'full', 'base');

  return { top, bottom, whole, shoes: findIn(items, 'shoes') };
}

export function canMakeOutfit(items: Kind[]) {
  const { top, bottom, whole } = findParts(items);
  return !!whole || (!!top && !!bottom);
}

export const isStarting = ({ items, day }: Pick<State, 'items' | 'day'>) =>
  !canMakeOutfit(items) && !day.length;

export function pickOutfit<T extends Kind>(items: T[]): T[] {
  const { top, bottom, whole, shoes } = findParts(items);
  const clothes = whole && !(top && bottom) ? [whole] : [top, bottom];
  const picked = [...clothes, shoes].filter(item => item !== undefined);

  return picked.length ? picked : items.slice(0, 1);
}

const nameThis = (item: Kind) => {
  const kind = getKindName(item);
  return `${/[^s]s$/.test(kind) ? 'these' : 'this'} ${kind}`;
};

function suggestMissing({ top, bottom }: ReturnType<typeof findParts>) {
  if (top) {
    return 'Trousers, shorts or a skirt, for example.';
  }

  return bottom
    ? 'A T-shirt, a shirt or a jumper, for example.'
    : 'A dress, or a top with trousers or a skirt.';
}

export function describeMissing(items: Kind[]) {
  const [first] = pickOutfit(items);

  if (!first) {
    return {
      title: 'Add clothes you wear',
      line: 'Lay each item flat or hang it up, then take a photo. Komoda makes an outfit from your clothes.',
    };
  }

  return {
    title: `Add something to wear with ${nameThis(first)}`,
    line: suggestMissing(findParts(items)),
  };
}

export const describeOutfit = (items: Kind[]) =>
  findParts(items).shoes
    ? { line: 'Add more clothes and Komoda makes a new one every day.', more: 'Add more' }
    : { line: 'You can add shoes too.', more: 'Add shoes or more' };
