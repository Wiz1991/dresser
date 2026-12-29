import type { After, GarmentType, Item } from '../types.ts';
import { getSlot, getTypeInfo, isShoe } from './kinds.ts';

type WithFabric = Pick<Item, 'comp'>;

const SILK = /silk|seide|soie|seda|seta/i;
const FINE = /viscose|rayon|modal|lyocell|tencel|cupro|acetate|lace/i;

const WOOL =
  /wool|(^|[^m])wol|cashmere|cachemire?|kas(ch|z)mir|merino|alpa[ckg]a|angora|\byak\b|mohair|laine|lana/i;

export const isMostly = (item: WithFabric, fibre: RegExp) =>
  (item.comp ?? [])
    .filter(part => fibre.test(part.fibre))
    .reduce((sum, part) => sum + part.pct, 0) >= 40;

export const isWool = (item: WithFabric) => isMostly(item, WOOL);

export const isSilk = (item: WithFabric) =>
  (item.comp ?? []).some(part => SILK.test(part.fibre) && part.pct >= 15);

export const isFine = (item: WithFabric) => isSilk(item) || isMostly(item, FINE);
export const isSynth = (item: WithFabric) => isMostly(item, /polyester|nylon|polyamid|acrylic/i);

export const isLeather = (item: Item) =>
  item.texture === 'leather' || isMostly(item, /leather|suede|nubuck|leder|cuir|cuero|pelle/i);

export const isStretchy = (item: { type: GarmentType; comp?: Item['comp'] }) =>
  item.type === 'leggings' ||
  (item.comp ?? []).some(part => /elast|spandex|lycra/i.test(part.fibre) && part.pct >= 1);

export const isPatterned = (item: Item) => !!item.pattern && item.pattern !== 'plain';

export const isChunky = (item: Item) =>
  ['cable', 'waffle', 'cord', 'rib', 'twill', 'melange', 'fleece'].includes(item.texture);

const knownWarmths = new WeakMap<Item, number>();

export const getWarmth = (item: Item) => {
  let value = knownWarmths.get(item);

  if (value === undefined) {
    value = item.warm ?? getTypeInfo(item).clo * getWarmthFactor(item);
    knownWarmths.set(item, value);
  }

  return value;
};

function getWarmthFactor(item: Item) {
  if (isWool(item) && getSlot(item) === 'mid') {
    return 1.1;
  }
  if (item.texture === 'fleece') {
    return 1.2;
  }

  return item.texture === 'linen' ? 0.8 : 1;
}

export const getStatusAfterWearing = (item: Item): After => item.after ?? getUsualStatus(item);

function getUsualStatus(item: Item): After {
  const usual = getTypeInfo(item).after;
  if (getSlot(item) === 'outer' || isShoe(item) || isLeather(item) || usual === 'wardrobe') {
    return 'wardrobe';
  }
  if (item.sport) {
    return 'laundry';
  }

  const staysFresh =
    (item.home && getSlot(item) !== 'base') || (item.type === 'tee' && isWool(item));

  return usual === 'laundry' && staysFresh ? 'worn' : usual;
}

export const isWipedClean = (item: Item) =>
  isShoe(item) || item.type === 'belt' || item.type === 'bag';
