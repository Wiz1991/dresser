import type { Item } from '../types.ts';
import { CARE_RULES, hasRule } from './care-rules.ts';
import type { Tumble } from './dryer.ts';
import { LOADS } from './loads.ts';
import type { Setting } from './programmes.ts';
import type { Wash } from './washes.ts';

export const formatTemperature = (temp: number) => (temp ? `${temp}°` : 'Cold');

export const formatMinutes = (minutes: number) => {
  if (minutes < 60) {
    return `${minutes} min`;
  }

  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest}` : ''}`;
};

export function getSetting({ programme, temp, spin }: Setting): string[] {
  const words = [programme.name, formatTemperature(temp)];

  if (spin !== undefined) {
    words.push(spin ? `${spin} rpm` : 'No spin');
  }
  if (programme.minutes) {
    words.push(formatMinutes(programme.minutes));
  }

  return words.filter(Boolean);
}

function getUsualCycle({ k, cls, action }: Wash) {
  if (k === 'wool') {
    return 'Wool cycle';
  }
  if (cls === 'delicate' || cls === 'silk') {
    return 'Delicate cycle';
  }

  return action === 'normal' ? 'Cotton cycle' : 'Gentle cycle';
}

export function getMachineSteps(wash: Wash): string[] {
  if (wash.set) {
    return getSetting(wash.set);
  }
  if (wash.k === 'clean' || wash.k === 'wipe') {
    return [LOADS[wash.k].how];
  }
  if (wash.k === 'hand' || wash.none) {
    return ['By hand', `up to ${wash.temp ?? 30}°`];
  }

  return [getUsualCycle(wash), formatTemperature(wash.temp ?? 30), `up to ${wash.spin} rpm`];
}

export const formatSetting = (wash: Wash) => getMachineSteps(wash).join(' · ');

export function formatTumbleDry({ programme, heat }: Tumble, times = 1) {
  if (!programme) {
    return heat > 1 ? 'Tumble dry' : 'Tumble dry low';
  }

  const each = programme.minutes && formatMinutes(programme.minutes);

  return [programme.name, each && (times > 1 ? `${times} × ${each}` : each)]
    .filter(Boolean)
    .join(' · ');
}

const lowercaseFirst = (text: string) => text[0].toLowerCase() + text.slice(1);

export function getDryingSteps(wash: Wash, isWashed = false): string[] {
  const { k, tumble, hang, flat, items } = wash;
  if (k === 'clean' || k === 'wipe') {
    return [];
  }

  const turns = [...Map.groupBy(tumble, ({ programme }) => programme?.id ?? '').values()];

  const lines = turns.map((same, index) => {
    const text = formatTumbleDry(same[0], same.length);

    if (index || isWashed) {
      return text;
    }

    return `Then ${same[0].programme ? text : lowercaseFirst(text)}`;
  });

  if (hang.length) {
    lines.push(turns.length || flat.length ? `Hang ${hang.length}` : 'Hang dry');
  }
  if (flat.length) {
    lines.push(turns.length || hang.length ? `Dry flat ${flat.length}` : 'Dry flat');
  }

  return [...lines, ...getDryingRules(items)];
}

const getDryingRules = (items: Item[]) =>
  (['dry-inside-out', 'shade', 'reshape'] as const).flatMap(rule => {
    const count = items.filter(item => hasRule(item, rule)).length;
    return count ? [CARE_RULES[rule] + (count < items.length ? ` ${count}` : '')] : [];
  });
