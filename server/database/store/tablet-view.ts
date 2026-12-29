import { isStainTag } from '../../../domain/laundry/stains.ts';
import { isWideLeg } from '../../../domain/outfits/score.ts';
import { getDressAge, getPerson } from '../../../domain/stylist/person.ts';
import type { Item, Look, Notice, Settings } from '../../../domain/types.ts';

export const WALL_PHOTOS = ['front', 'back', 'flat', 'shop'];
const AGE_BANDS = [16, 21, 27, 31, 33];
const WALL_NOTICES: Notice['kind'][] = ['wash', 'plan', 'trip'];
const WIDE_HEM = 24;

function toTabletTag(tag: string): string[] {
  if (isStainTag(tag) || /^dates?$/i.test(tag)) {
    return [tag];
  }

  return /\bstain/i.test(tag) ? ['stain'] : [];
}

export const toTabletItem = (item: Item): Item => ({
  ...without(item, [
    'price',
    'currency',
    'store',
    'url',
    'code',
    'bought',
    'notes',
    'calls',
    'fit',
  ]),
  ...(isWideLeg(item) && { fit: { hem: WIDE_HEM } }),
  tags: item.tags.flatMap(toTabletTag),
  src: {},
  photos: Object.fromEntries(
    Object.entries(item.photos ?? {}).filter(
      ([name]) => WALL_PHOTOS.includes(name) || name === 'shown' || name === 'worn',
    ),
  ),
});

export const isNoticeForTablet = (notice: Notice) => WALL_NOTICES.includes(notice.kind);

export const toTabletSettings = (settings: Settings, items: Item[]): Settings => ({
  ...settings,
  calendars: [],
  body: {},
  look: lookForTablet(items, settings),
  ntfy: undefined,
  mailShops: [],
  shops: [],
  sizes: {},
  budget: undefined,
});

function lookForTablet(items: Item[], settings: Settings): Look {
  const wearer = getPerson(items, settings);
  const age = getDressAge(wearer);

  return {
    ...without(settings.look, ['note', 'born', 'src', 'seems', 'build', 'liked', 'board']),
    derived: { shape: wearer.shape, ...(age && { age: getAgeBand(age) }) },
  };
}

const getAgeBand = (age: number) => AGE_BANDS.findLast(from => from <= age) ?? AGE_BANDS[0];

function without<T extends object, K extends keyof T>(thing: T, names: K[]): Omit<T, K> {
  const rest = { ...thing };

  for (const name of names) {
    delete rest[name];
  }

  return rest;
}
