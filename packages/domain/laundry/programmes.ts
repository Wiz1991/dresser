import type { Fabric, Item, Machine, Programme } from '../types.ts';
import {
  type Cloth,
  getCloth,
  getGentleness,
  getMaxSpin,
  getMaxTemperature,
  getWashAction,
  isDark,
  isMachineLabelled,
  isMadeFor,
} from './cloths.ts';
import { weighItem } from './weight.ts';

export interface Setting {
  programme: Programme;
  temp: number;
  spin?: number;
  max?: number;
}

export type Washer = Pick<Machine, 'programmes' | 'kg' | 'dryKg' | 'spins'>;

const DRUM_SHARE = [1, 2 / 3, 1 / 3];

const TAKES: Record<Cloth, Fabric[]> = {
  cotton: ['cotton', 'mixed', 'synthetic', 'delicate'],
  synthetic: ['synthetic', 'mixed', 'delicate'],
  delicate: ['delicate', 'silk'],
  silk: ['silk'],
  wool: ['wool'],
  outdoor: ['outdoor'],
  down: ['down'],
};

const GENERAL: Fabric[] = ['cotton', 'synthetic', 'mixed', 'delicate', 'wool', 'silk'];

export const USUAL: Washer = {
  spins: [],
  programmes: (
    [
      ['cotton', 'normal', 7, ['cotton', 'mixed']],
      ['synthetic', 'mild', 3.5, ['synthetic', 'mixed', 'outdoor']],
      ['delicate', 'mild', 2, ['delicate', 'down']],
      ['wool', 'verymild', 2, ['wool', 'silk']],
    ] as const
  ).map(([id, action, kg, fabrics]) => ({
    id,
    name: id,
    use: 'wash',
    fabrics: [...fabrics],
    action,
    temps: [0, 20, 30, 40, 60],
    kg,
    unsure: [],
    by: 'you',
  })),
};

export function getTargetTemperature(items: Item[]) {
  const isTender = items.some(
    item => !['cotton', 'synthetic'].includes(getCloth(item)) || isDark(item),
  );

  return Math.min(...items.map(getMaxTemperature), isTender ? 30 : 40);
}

function getGentlenessFor(item: Item, programme: Programme) {
  const cloth = getCloth(item);
  if ((cloth === 'wool' || cloth === 'silk') && programme.fabrics.includes(cloth)) {
    return item.care?.mild ? 1 : 0;
  }

  return getGentleness(getWashAction(item));
}

function getLimitsFor({ special, fabrics }: Programme): Fabric[] | null {
  if (special) {
    return [special];
  }

  return fabrics.some(fabric => GENERAL.includes(fabric))
    ? null
    : fabrics.filter(fabric => fabric !== 'hand');
}

function getPlaces(items: Item[], programme: Programme): number[] | null {
  const only = getLimitsFor(programme);
  if (only) {
    return items.every(item => only.some(fabric => isMadeFor(fabric, item))) ? [0] : null;
  }

  const getPlace = (cloth: Cloth) => {
    const place = TAKES[cloth].findIndex(fabric => programme.fabrics.includes(fabric));

    const mayGoWithSynthetics =
      cloth === 'outdoor' &&
      programme.fabrics.includes('synthetic') &&
      items.filter(item => getCloth(item) === cloth).every(isMachineLabelled);

    return place < 0 && mayGoWithSynthetics ? 2 : place;
  };

  const places = [...new Set(items.map(getCloth))].map(getPlace);
  return places.includes(-1) ? null : places;
}

function getTemperatureFor({ temps }: Programme, most: number, requested: number) {
  const allowed = temps.filter(temp => temp <= most);
  const enough = allowed.filter(temp => temp <= requested);
  if (enough.length) {
    return Math.max(...enough);
  }

  return allowed.length ? Math.min(...allowed) : null;
}

function getSpinFor(programme: Programme, washer: Washer, items: Item[]) {
  const most = Math.min(programme.spin ?? Infinity, getMaxSpin(items));
  const choices = washer.spins.filter(spin => spin <= most);
  if (choices.length) {
    return Math.max(...choices);
  }

  const isUnknown = programme.spin === undefined && !washer.spins.length;
  return isUnknown || !Number.isFinite(most) ? undefined : most;
}

function getRoomFor(programme: Programme, washer: Washer) {
  const limits = [
    programme.kg,
    washer.kg && washer.kg * DRUM_SHARE[getGentleness(programme.action)],
    programme.use === 'washdry' && washer.dryKg,
  ].filter((kg): kg is number => !!kg);

  return limits.length ? Math.round(Math.min(...limits) * 10) / 10 : undefined;
}

export function getSafeProgrammes(
  washer: Washer,
  items: Item[],
  isByHand = false,
  use: 'wash' | 'washdry' = 'wash',
): Setting[] {
  const most = Math.min(...items.map(getMaxTemperature));
  const requested = getTargetTemperature(items);
  const kg = weighItem(items);
  const safe: { setting: Setting; score: number }[] = [];

  for (const programme of washer.programmes) {
    const gentlest = Math.max(...items.map(item => getGentlenessFor(item, programme)));
    const extraGentle = getGentleness(programme.action) - gentlest;
    const isWrongKind = programme.use !== use || !programme.temps.length;
    if (isWrongKind || extraGentle < 0 || (isByHand && !programme.fabrics.includes('hand'))) {
      continue;
    }

    const places = getPlaces(items, programme);
    const temp = getTemperatureFor(programme, most, requested);
    if (!places || temp === null) {
      continue;
    }

    const spin = getSpinFor(programme, washer, items);
    const max = getRoomFor(programme, washer);

    const score =
      (getLimitsFor(programme) ? 1.5 : 0) -
      (places.reduce((sum, place) => sum + place, 0) / places.length) * 2 -
      extraGentle * 1.2 -
      Math.abs(temp - requested) / 10 -
      (programme.quick ? 3 : 0) -
      (max && kg > max ? 2 : 0) -
      programme.unsure.length * 0.5;

    const setting = { programme, temp, ...(spin !== undefined && { spin }), ...(max && { max }) };
    safe.push({ setting, score });
  }

  return safe.sort((one, other) => other.score - one.score).map(({ setting }) => setting);
}
