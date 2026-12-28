// Sorts dirty clothes into washes, each on the programme that suits it.

import { getHsl } from '../clothes/colour.ts';
import type { Action, Item, Machine } from '../types.ts';
import { hasRule } from './care-rules.ts';
import {
  ACTIONS,
  getCloth,
  getGentleness,
  getLightness,
  getMaxSpin,
  getMaxTemperature,
  getWashAction,
  isCareUnknown,
  isDenim,
  isPale,
  losesDye,
} from './cloths.ts';
import { getMaxDryerHeat, planDrying, splitByWeight, type Tumble } from './dryer.ts';
import { type Group, getGroupKey, getWashGroups, nameOf } from './groups.ts';
import { getLoad, LOADS, type LoadKey } from './loads.ts';
import {
  getSafeProgrammes,
  getTargetTemperature,
  type Setting,
  USUAL,
  type Washer,
} from './programmes.ts';
import { getStain, getStainTreatment } from './stains.ts';
import type { Dry } from './wash-time.ts';
import { weighItem } from './weight.ts';

// What to do to a load besides choosing the programme.

interface Tip {
  text: string;
  ids?: string[];
}
const ZIPS = [
  'jeans',
  'chinos',
  'trousers',
  'shorts',
  'hoodie',
  'jacket',
  'shell',
  'gilet',
  'overshirt',
  'skirt',
];
const isFine = (item: Item) => ['delicate', 'silk'].includes(getCloth(item));

const TIPS: [string, (item: Item) => boolean][] = [
  // a tag of their own, which does not say what made it
  ['Treat stain', item => !getStain(item) && item.tags.some(tag => /\bstain/i.test(tag))],
  [
    'Inside out',
    item =>
      hasRule(item, 'inside-out') ||
      isDenim(item) ||
      item.pattern === 'print' ||
      getLightness(item) < 0.35 ||
      getCloth(item) === 'wool',
  ],
  ['Zips closed', item => hasRule(item, 'fasten') || ZIPS.includes(item.type)],
  ['Mesh bag', item => hasRule(item, 'wash-bag') || isFine(item) || item.type === 'swimwear'],
];
/** What each stain needs, one tip for the pieces that need the same. */
function stainTips(items: Item[]): Tip[] {
  const stained = items.flatMap(item => {
    const stain = getStain(item);
    return stain ? [{ id: item.id, text: getStainTreatment(item, stain) }] : [];
  });
  return [...Map.groupBy(stained, ({ text }) => text)].map(([text, pieces]) => ({
    text,
    ids: pieces.map(({ id }) => id),
  }));
}
function tipsFor(items: Item[], setting?: Setting): Tip[] {
  const general: Tip[] = TIPS.map(([text, isFor]) => ({
    text,
    ids: items.filter(isFor).map(item => item.id),
  })).filter(tip => tip.ids.length);
  const tips = [...stainTips(items), ...general];
  const hatesSoftener = (item: Item) =>
    item.sport || ['outdoor', 'down'].includes(getCloth(item)) || hasRule(item, 'no-softener');
  if (items.some(hatesSoftener) || setting?.programme.softener === false) {
    tips.push({ text: 'No softener' });
  }
  return tips;
}

function detergentFor(items: Item[]): string {
  const cloths = new Set(items.map(getCloth));
  if (cloths.has('wool') || cloths.has('silk')) {
    return 'Wool and silk detergent';
  }
  if (cloths.has('delicate')) {
    return 'Gentle detergent';
  }
  if (cloths.has('outdoor') || cloths.has('down')) {
    return 'Liquid detergent';
  }
  const isWhite = items.every(
    item => getLightness(item) > 0.88 && getHsl(item.hex).s < 0.3 && item.pattern === 'plain',
  );
  return isWhite && items.every(item => item.care?.bleach) ? 'White detergent' : 'Colour detergent';
}

/** Why nothing on this machine is safe for it. */
function noProgrammeText(items: Item[]): string {
  const cloths = new Set(items.map(getCloth));
  if (cloths.has('wool')) {
    return 'No wool programme on this machine';
  }
  if (cloths.has('silk')) {
    return 'No silk programme on this machine';
  }
  if (cloths.has('down')) {
    return 'No programme for down on this machine';
  }
  if (cloths.has('outdoor')) {
    return 'No programme for rainwear on this machine';
  }
  return `No programme this gentle at ${Math.min(...items.map(getMaxTemperature))}° or cooler`;
}

/** Dye could run: which pieces to leave out, the smaller side. */
function dyeRiskIn(items: Item[]): Item[] {
  const running = items.filter(losesDye);
  const pale = items.filter(isPale);
  if (!running.length || !pale.length) {
    return [];
  }
  return running.length > pale.length ? pale : running;
}

export interface Wash {
  /** stays the same while the pieces do not change group */
  id: string;
  cls?: string;
  shade?: 'dark' | 'light';
  k: LoadKey;
  name: string;
  items: Item[];
  kg: number;
  fill: number | null;
  /** only with a machine on file */
  set?: Setting;
  /** highest temperature every label allows, or the cooler one that is enough */
  temp?: number;
  /** highest rpm that is kind to all of it, whatever the machine */
  spin?: number;
  action?: Action;
  /** the piece whose label sets the temperature */
  because?: Item;
  detergent?: string;
  tips: Tip[];
  tumble: Tumble[];
  hang: Item[];
  flat: Item[];
  /** a programme that washes and dries all of it in one go */
  both?: Setting;
  /** nothing on this machine is safe for it */
  none?: string;
  /** no label and no fabric */
  blind: Item[];
  /** for things to wash by hand: a programme the manual allows for them */
  also?: Setting;
  /** a figure of the programme still has to be checked */
  check?: boolean;
  /** dye could run and which pieces to leave out */
  dye: Item[];
}
/** What there is to wash and dry with. */
interface Equipment {
  washer: Washer;
  /** The programmes come from the manual of this machine, not from what is usual. */
  isOnFile: boolean;
  dryer?: Dry;
}
function getEquipment(machine?: Machine | null, dryer?: Dry): Equipment {
  const isOnFile = !!machine?.programmes.some(programme => programme.use === 'wash');
  return { washer: isOnFile ? machine! : USUAL, isOnFile, dryer };
}

const BY_HAND = ['hand', 'clean', 'wipe'] as const;
const isByHand = (key: LoadKey) => (BY_HAND as readonly LoadKey[]).includes(key);
/** Without a machine on file. */
const USUAL_KG = 4;

/** Sorts everything into washes: what is safe together, on the programme that suits it. Pieces keep the order they come in, so the urgent ones go first when a load has to be split. */
export function sortIntoWashes(items: Item[], machine?: Machine | null, dryer?: Dry): Wash[] {
  const equipment = getEquipment(machine, dryer);
  const { washer } = equipment;
  const inDrum = items.filter(item => !isByHand(getLoad(item)));
  const groups = getWashGroups(inDrum, washer);
  const loads = groups.flatMap(group => {
    const name = nameOf(group, groups);
    const ordered = inDrum.filter(item => group.items.includes(item));
    // too heavy for one go: as many as fit, then the rest
    const parts = splitByWeight(ordered, getSafeProgrammes(washer, group.items)[0]?.max);
    return parts.map((part, index) => {
      const numbered = parts.length > 1 ? `${name} ${index + 1}` : name;
      return getWash(group, part, equipment, numbered, index);
    });
  });
  numberSameNames(loads);
  const others = BY_HAND.map(key =>
    withoutDrum(
      key,
      items.filter(item => getLoad(item) === key),
      equipment,
    ),
  );
  return [...loads, ...others.filter(wash => wash.items.length)];
}
/** Two groups can end up under one name, such as gentle darks of two kinds. */
function numberSameNames(loads: Wash[]) {
  for (const { name } of loads) {
    const same = loads.filter(other => other.name === name);
    if (same.length > 1) {
      same.forEach((wash, index) => {
        wash.name = `${name} ${index + 1}`;
      });
    }
  }
}

/** Things to wash by hand, to bring to the cleaner or to wipe. */
function withoutDrum(
  key: (typeof BY_HAND)[number],
  items: Item[],
  { washer, isOnFile, dryer }: Equipment,
): Wash {
  const wash: Wash = {
    id: key,
    k: key,
    name: LOADS[key].name,
    items,
    kg: weighItem(items),
    fill: null,
    tips: stainTips(items),
    tumble: [],
    hang: [],
    flat: [],
    blind: items.filter(isCareUnknown),
    dye: [],
  };
  if (key !== 'hand') {
    return wash;
  }
  const also = isOnFile && items.length ? getSafeProgrammes(washer, items, true)[0] : undefined;
  return {
    ...wash,
    ...planDrying(items, dryer),
    temp: Math.min(30, ...items.map(getMaxTemperature)),
    detergent: 'Gentle detergent',
    ...(also && { also }),
  };
}

/** One load of a group. `index`: which part of it, when it is too heavy for one go. */
function getWash(
  group: Group,
  items: Item[],
  equipment: Equipment,
  name: string,
  index: number,
): Wash {
  const { cls, shade, alone } = group;
  const { washer, isOnFile, dryer } = equipment;
  const setting = getSafeProgrammes(washer, items).at(0);
  const kg = weighItem(items);
  const temp = setting?.temp ?? getTargetTemperature(items);
  const strictest = [...items].sort(
    (one, other) => getMaxTemperature(one) - getMaxTemperature(other),
  )[0];
  const isLimited =
    temp <= getMaxTemperature(strictest) &&
    items.some(item => getMaxTemperature(item) > getMaxTemperature(strictest));
  const dried = planDrying(items, dryer);
  const canAllTumble = !!dryer?.dryer && !dried.hang.length && !dried.flat.length;
  const both = isOnFile && canAllTumble ? washAndDry(items, kg, washer) : undefined;
  return {
    id: `${cls}-${shade}${alone ? `-${alone}` : ''}${index ? `-${index + 1}` : ''}`,
    cls,
    shade,
    k: getGroupKey({ ...group, items }),
    name,
    items,
    kg,
    fill: kg / (setting?.max || USUAL_KG),
    temp,
    spin: getMaxSpin(items),
    action: ACTIONS[Math.max(...items.map(item => getGentleness(getWashAction(item))))],
    ...(isOnFile && setting && { set: setting, check: hasUnsureFigure(setting) }),
    ...(isOnFile && !setting && { none: noProgrammeText(items) }),
    ...(isLimited && { because: strictest }),
    detergent: detergentFor(items),
    tips: tipsFor(items, setting),
    ...dried,
    ...(both && { both }),
    blind: items.filter(isCareUnknown),
    dye: dyeRiskIn(items),
  };
}
const hasUnsureFigure = ({ programme }: Setting) =>
  programme.unsure.some(figure => figure !== 'name');
/** A programme that washes and dries in one go. */
function washAndDry(items: Item[], kg: number, washer: Washer) {
  const canBeHot = items.every(item => getMaxDryerHeat(item) === 2);
  return getSafeProgrammes(washer, items, false, 'washdry').find(
    ({ programme, max }) => (programme.action !== 'normal' || canBeHot) && (!max || kg <= max),
  );
}

/** The same load with fewer or more pieces in it. */
export function changeWash(wash: Wash, items: Item[], machine?: Machine | null, dryer?: Dry): Wash {
  if (!items.length || !wash.cls) {
    return {
      ...wash,
      items,
      kg: weighItem(items),
      ...(wash.k === 'hand' && planDrying(items, dryer)),
      blind: items.filter(isCareUnknown),
      dye: [],
    };
  }
  const group = { cls: wash.cls, shade: wash.shade!, items };
  return { ...getWash(group, items, getEquipment(machine, dryer), wash.name, 0), id: wash.id };
}
