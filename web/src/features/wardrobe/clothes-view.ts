import { getHsl } from '../../../../domain/clothes/colour.ts';
import { getSlot, getTypeInfo, SLOT_NAMES, TYPES } from '../../../../domain/clothes/kinds.ts';
import { getLocation } from '../../../../domain/laundry/availability.ts';
import { convertPrice } from '../../../../domain/prices.ts';
import { DAY } from '../../../../domain/time.ts';
import type { Item, Slot, State } from '../../../../domain/types.ts';
import { type Family, getColourFamily } from '../../lib/colour.ts';
import { judgeFit } from '../../lib/fitcheck/judge.ts';
import { canCheckFit, findReference } from '../../lib/fitcheck/reference.ts';
import { formatPrice } from '../../lib/price.ts';
import {
  capitalise,
  formatDay,
  getCostPerWear,
  getStatusText,
  getWornNote,
} from '../../lib/words.ts';
import { REPLACE_TAG } from '../garment/replace-tag.ts';
import { KIND_ORDER } from './kinds.ts';
import { isInLaundry } from './looks.ts';

export type StatusFilter = 'ready' | 'wash' | 'home' | 'away' | 'unworn' | 'nofit';
export type SortOrder = 'type' | 'new' | 'most' | 'least' | 'cost';

export interface ClothesView {
  query: string;
  kind: Slot | '';
  statuses: StatusFilter[];
  colours: Family[];
  tags: string[];
  sort: SortOrder;
}

export const FRESH_VIEW: ClothesView = {
  query: '',
  kind: '',
  statuses: [],
  colours: [],
  tags: [],
  sort: 'type',
};

export const STATUS_FILTERS: [StatusFilter, string][] = [
  ['ready', 'Clean'],
  ['wash', 'Laundry'],
  ['home', 'At home'],
  ['away', 'Away'],
  ['unworn', 'Not worn in 6 months'],
  ['nofit', 'Does not fit'],
];

export const SORT_ORDERS: [SortOrder, string][] = [
  ['type', 'Kind'],
  ['new', 'Newest'],
  ['most', 'Most worn'],
  ['least', 'Least worn'],
  ['cost', 'Cost per wear'],
];

export const toggleIn = <T>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter(other => other !== value) : [...list, value];

const HALF_YEAR = 180 * DAY;
const GARMENT_TYPES = Object.keys(TYPES);

type Wardrobe = Pick<State, 'items' | 'now' | 'settings'>;
const getPlace = (item: Item, state: Wardrobe) => getLocation(item, state.now, state.settings).k;

function isUnworn(item: Item, state: Wardrobe) {
  const lastSeen = item.last ?? item.bought ?? item.created;
  return !item.home && lastSeen < state.now - HALF_YEAR;
}

function isWrongSize(item: Item, state: Wardrobe) {
  if (!canCheckFit(item)) {
    return false;
  }

  const verdict = judgeFit(item, state.settings.body, findReference(state, item));
  return verdict.k === 'bad' || (verdict.k === 'warn' && verdict.by === 'body');
}

const STATUS_TESTS: Record<StatusFilter, (item: Item, state: Wardrobe) => boolean> = {
  ready: (item, state) => getPlace(item, state) === 'ready',
  wash: isInLaundry,
  home: item => !!item.home,
  away: (item, state) => getPlace(item, state) === 'away',
  unworn: isUnworn,
  nofit: isWrongSize,
};

export function listSearchWords(item: Item): string {
  const code = item.code ?? '';

  return [
    item.name,
    item.brand,
    item.colour,
    getColourFamily(item.hex),
    getTypeInfo(item).label,
    SLOT_NAMES[getSlot(item)],
    item.comp.map(part => part.fibre).join(' '),
    item.tags.join(' '),
    code,
    code.replace(/\W/g, ''),
    item.store ?? '',
    item.pattern === 'plain' ? '' : item.pattern,
    item.size,
  ]
    .join(' ')
    .toLowerCase();
}

const isSameTag = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

export function filterClothes(
  state: Wardrobe,
  view: Pick<ClothesView, 'query' | 'statuses' | 'colours' | 'tags'>,
  searchWords: Map<string, string>,
): Item[] {
  const words = view.query.split(/\s+/).filter(Boolean);

  return state.items.filter(
    item =>
      words.every(word => searchWords.get(item.id)!.includes(word)) &&
      view.statuses.every(status => STATUS_TESTS[status](item, state)) &&
      view.tags.every(tag => item.tags.some(other => isSameTag(other, tag))) &&
      (!view.colours.length || view.colours.includes(getColourFamily(item.hex))),
  );
}

export function listGroups(items: Item[]): string[] {
  const groups = new Map<string, { tag: string; count: number }>();

  for (const tag of items.flatMap(item => item.tags)) {
    if (tag !== REPLACE_TAG) {
      const group = groups.get(tag.toLowerCase());
      groups.set(tag.toLowerCase(), { tag: group?.tag ?? tag, count: (group?.count ?? 0) + 1 });
    }
  }

  return [...groups.values()]
    .sort((one, other) => other.count - one.count || one.tag.localeCompare(other.tag))
    .map(({ tag }) => tag);
}

const roundToCents = (amount: number) => Math.round(amount * 100) / 100;

function convertCostPerWear(item: Item, state: Pick<State, 'settings' | 'rates'>) {
  const cost = getCostPerWear(item);
  if (cost === undefined) {
    return Infinity;
  }

  const { currency } = state.settings;
  return convertPrice(roundToCents(cost), item.currency ?? currency, currency, state.rates) ?? cost;
}

const compareKinds = (one: Item, other: Item) =>
  KIND_ORDER.indexOf(getSlot(one)) - KIND_ORDER.indexOf(getSlot(other)) ||
  GARMENT_TYPES.indexOf(one.type) - GARMENT_TYPES.indexOf(other.type) ||
  getHsl(other.hex).l - getHsl(one.hex).l ||
  one.created - other.created;

export function sortClothes(items: Item[], order: SortOrder, state: State): Item[] {
  if (order === 'type') {
    return [...items].sort(compareKinds);
  }

  const rank: Record<Exclude<SortOrder, 'type'>, (item: Item) => number> = {
    new: item => -item.created,
    most: item => -item.total,
    least: item => item.total,
    cost: item => convertCostPerWear(item, state),
  };

  const getRank = rank[order];

  return [...items].sort(
    (one, other) => getRank(one) - getRank(other) || one.name.localeCompare(other.name),
  );
}

export function describeInList(item: Item, order: SortOrder, state: State): string {
  if (order === 'cost') {
    const cost = getCostPerWear(item);

    return cost === undefined
      ? ''
      : `${formatPrice(state, roundToCents(cost), item.currency)} per wear`;
  }

  if (order === 'new') {
    return capitalise(formatDay(item.created));
  }

  return getPlace(item, state) === 'ready'
    ? getWornNote(item, state)
    : getStatusText(item, state.settings);
}
