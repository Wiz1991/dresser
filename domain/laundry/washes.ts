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
import { getMaxDryerHeat, planDrying, ROUNDING, splitByWeight, type Tumble } from './dryer.ts';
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

function getStainTips(items: Item[]): Tip[] {
  const stained = items.flatMap(item => {
    const stain = getStain(item);
    return stain ? [{ id: item.id, text: getStainTreatment(item, stain) }] : [];
  });

  return [...Map.groupBy(stained, ({ text }) => text)].map(([text, pieces]) => ({
    text,
    ids: pieces.map(({ id }) => id),
  }));
}

function getTipsFor(items: Item[], setting?: Setting): Tip[] {
  const general: Tip[] = TIPS.map(([text, isFor]) => ({
    text,
    ids: items.filter(isFor).map(item => item.id),
  })).filter(tip => tip.ids.length);

  const tips = [...getStainTips(items), ...general];
  const hatesSoftener = (item: Item) =>
    item.sport || ['outdoor', 'down'].includes(getCloth(item)) || hasRule(item, 'no-softener');
  if (items.some(hatesSoftener) || setting?.programme.softener === false) {
    tips.push({ text: 'No softener' });
  }

  return tips;
}

function getDetergentFor(items: Item[]): string {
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

function getNoProgrammeText(items: Item[]): string {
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

function getDyeRiskIn(items: Item[]): Item[] {
  const running = items.filter(losesDye);
  const pale = items.filter(isPale);
  if (!running.length || !pale.length) {
    return [];
  }

  return running.length > pale.length ? pale : running;
}

export interface Wash {
  id: string;
  cls?: string;
  shade?: 'dark' | 'light';
  k: LoadKey;
  name: string;
  items: Item[];
  kg: number;
  fill: number | null;
  set?: Setting;
  temp?: number;
  spin?: number;
  action?: Action;
  because?: Item;
  detergent?: string;
  tips: Tip[];
  tumble: Tumble[];
  hang: Item[];
  flat: Item[];
  both?: Setting;
  none?: string;
  blind: Item[];
  also?: Setting;
  check?: boolean;
  dye: Item[];
}

interface Equipment {
  washer: Washer;
  isOnFile: boolean;
  dryer?: Dry;
}

function getEquipment(machine?: Machine | null, dryer?: Dry): Equipment {
  const isOnFile = !!machine?.programmes.some(programme => programme.use === 'wash');
  return { washer: isOnFile ? machine! : USUAL, isOnFile, dryer };
}

const BY_HAND = ['hand', 'clean', 'wipe'] as const;
const isByHand = (key: LoadKey) => (BY_HAND as readonly LoadKey[]).includes(key);
const USUAL_KG = 4;

export function sortIntoWashes(items: Item[], machine?: Machine | null, dryer?: Dry): Wash[] {
  const equipment = getEquipment(machine, dryer);
  const { washer } = equipment;
  const inDrum = items.filter(item => !isByHand(getLoad(item)));
  const groups = getWashGroups(inDrum, washer);

  const loads = groups.flatMap(group => {
    const name = nameOf(group, groups);
    const ordered = inDrum.filter(item => group.items.includes(item));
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
    tips: getStainTips(items),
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

function getWash(
  group: Group,
  items: Item[],
  equipment: Equipment,
  name: string,
  index: number,
): Wash {
  const { cls, shade, alone } = group;
  const { washer, isOnFile, dryer } = equipment;
  const kg = weighItem(items);
  const settings = getSafeProgrammes(washer, items);
  const setting = settings.find(({ max }) => !max || kg <= max + ROUNDING) ?? settings.at(0);
  const temp = setting?.temp ?? getTargetTemperature(items);
  const strictest = [...items].sort(
    (one, other) => getMaxTemperature(one) - getMaxTemperature(other),
  )[0];
  const isLimited =
    temp <= getMaxTemperature(strictest) &&
    items.some(item => getMaxTemperature(item) > getMaxTemperature(strictest));
  const dried = planDrying(items, dryer);
  const canAllTumble = !!dryer?.dryer && !dried.hang.length && !dried.flat.length;
  const both = isOnFile && canAllTumble ? getWashAndDry(items, kg, washer) : undefined;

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
    ...(isOnFile && !setting && { none: getNoProgrammeText(items) }),
    ...(isLimited && { because: strictest }),
    detergent: getDetergentFor(items),
    tips: getTipsFor(items, setting),
    ...dried,
    ...(both && { both }),
    blind: items.filter(isCareUnknown),
    dye: getDyeRiskIn(items),
  };
}

const hasUnsureFigure = ({ programme }: Setting) =>
  programme.unsure.some(figure => figure !== 'name');

function getWashAndDry(items: Item[], kg: number, washer: Washer) {
  const canBeHot = items.every(item => getMaxDryerHeat(item) === 2);

  return getSafeProgrammes(washer, items, false, 'washdry').find(
    ({ programme, max }) => (programme.action !== 'normal' || canBeHot) && (!max || kg <= max),
  );
}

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
