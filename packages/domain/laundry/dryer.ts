import type { Fabric, Item, Programme } from '../types.ts';
import { getCareRules } from './care.ts';
import { hasRule } from './care-rules.ts';
import { type Cloth, getCloth, getGentleness, isMadeFor } from './cloths.ts';
import { getStain } from './stains.ts';
import type { Dry } from './wash-time.ts';
import { weighItem } from './weight.ts';

const DRIES: Record<Cloth, Fabric[]> = {
  cotton: ['cotton', 'mixed', 'synthetic'],
  synthetic: ['synthetic', 'mixed'],
  delicate: ['delicate', 'synthetic'],
  silk: ['silk'],
  wool: ['wool'],
  outdoor: ['outdoor', 'synthetic'],
  down: ['down', 'synthetic'],
};

const HOT_ENOUGH: Cloth[] = ['cotton', 'synthetic', 'outdoor', 'down'];
export const ROUNDING = 0.01;

const mustHang = (item: Item) =>
  hasRule(item, 'line-dry') || hasRule(item, 'dry-flat') || !!getStain(item);

export function getMaxDryerHeat(item: Item): 0 | 1 | 2 {
  const { wash, tumble, heat } = getCareRules(item);
  const isWashed = wash === 'machine' || wash === 'wool';
  if (!isWashed || !tumble || mustHang(item)) {
    return 0;
  }

  return heat === 2 && HOT_ENOUGH.includes(getCloth(item)) ? 2 : 1;
}

function getPlace(item: Item, programme: Programme) {
  if (programme.special) {
    return isMadeFor(programme.special, item) ? 0 : -1;
  }

  return DRIES[getCloth(item)].findIndex(fabric => programme.fabrics.includes(fabric));
}

function getLevelPenalty({ level }: Programme, isForIroning: boolean) {
  switch (level) {
    case 'iron':
      return isForIroning ? 0 : 2;
    case 'extra':
      return 1.5;
    case 'time':
      return 2.5;
    default:
      return isForIroning ? 1 : 0;
  }
}

export function getDryerProgrammes(items: Item[], dryer?: Dry): Programme[] {
  if (
    !dryer?.dryer ||
    !dryer.dries ||
    !items.length ||
    items.some(item => !getMaxDryerHeat(item))
  ) {
    return [];
  }

  const gentlest = items.some(item => getMaxDryerHeat(item) === 1) ? 1 : 0;
  const kg = weighItem(items);
  const isForIroning = items.every(item => item.type === 'shirt' && getCareRules(item).iron > 0);
  const safe: { programme: Programme; score: number }[] = [];

  for (const programme of dryer.dries) {
    const extraGentle = getGentleness(programme.action) - gentlest;
    if (programme.use !== 'dry' || extraGentle < 0) {
      continue;
    }

    const places = items.map(item => getPlace(item, programme));
    if (places.includes(-1)) {
      continue;
    }

    const score =
      (programme.special ? 1.5 : 0) -
      places.reduce((sum, place) => sum + place, 0) / places.length -
      extraGentle * 0.8 -
      getLevelPenalty(programme, isForIroning) -
      (programme.quick ? 3 : 0) -
      (programme.kg && kg > programme.kg ? 2 : 0) -
      programme.unsure.length * 0.5;

    safe.push({ programme, score });
  }

  return safe.sort((one, other) => other.score - one.score).map(({ programme }) => programme);
}

export function getTumbleProgramme(item: Item, dryer?: Dry): Programme | true | null {
  if (!dryer?.dryer || !getMaxDryerHeat(item)) {
    return null;
  }
  if (dryer.dries?.length) {
    return getDryerProgrammes([item], dryer)[0] ?? null;
  }

  return ['wool', 'silk'].includes(getCloth(item)) ? null : true;
}

const isWoolly = (item: Item) =>
  getCloth(item) === 'wool' || item.type === 'knit' || item.type === 'cardigan';

const driesFlat = (item: Item) =>
  hasRule(item, 'dry-flat') || (isWoolly(item) && !hasRule(item, 'line-dry'));

export interface Tumble {
  programme?: Programme;
  heat: 1 | 2;
  items: Item[];
}

export function planDrying(
  items: Item[],
  dryer?: Dry,
): { tumble: Tumble[]; hang: Item[]; flat: Item[] } {
  const inDryer = items.filter(item => getTumbleProgramme(item, dryer));
  const others = items.filter(item => !inDryer.includes(item));

  return {
    tumble: getTurnsFor(inDryer, dryer),
    hang: others.filter(item => !driesFlat(item)),
    flat: others.filter(driesFlat),
  };
}

interface DryerRun {
  programme: Programme;
  items: Item[];
}

function getTurnsFor(items: Item[], dryer?: Dry): Tumble[] {
  if (!items.length) {
    return [];
  }
  if (!dryer?.dries?.length) {
    return [{ heat: Math.min(...items.map(getMaxDryerHeat)) as 1 | 2, items }];
  }

  const turns: DryerRun[] = [];

  for (const item of items) {
    const programme = getTumbleProgramme(item, dryer) as Programme;
    const same = turns.find(turn => turn.programme.id === programme.id);

    if (same) {
      same.items.push(item);
    } else {
      turns.push({ programme, items: [item] });
    }
  }

  while (joinTwo(turns, items, dryer)) {}

  return turns.flatMap(({ programme, items: all }) =>
    splitByWeight(all, programme.kg).map(
      (part): Tumble => ({ programme, heat: getGentleness(programme.action) ? 1 : 2, items: part }),
    ),
  );
}

function joinTwo(turns: DryerRun[], items: Item[], dryer: Dry) {
  for (const one of turns) {
    for (const other of turns) {
      if (one === other) {
        continue;
      }

      const all = items.filter(item => one.items.includes(item) || other.items.includes(item));
      const programme = getDryerProgrammes(all, dryer).find(
        ({ kg }) => !kg || weighItem(all) <= kg + ROUNDING,
      );

      if (programme) {
        one.programme = programme;
        one.items = all;
        turns.splice(turns.indexOf(other), 1);
        return true;
      }
    }
  }

  return false;
}

export function splitByWeight(items: Item[], most = Infinity): Item[][] {
  const parts: Item[][] = [];

  for (const item of items) {
    const roomy = parts.find(part => weighItem([...part, item]) <= most + ROUNDING);

    if (roomy) {
      roomy.push(item);
    } else {
      parts.push([item]);
    }
  }

  return parts;
}
