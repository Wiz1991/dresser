import { OCCASIONS } from '../clothes/occasions.ts';
import { DAY, getWardrobeDay } from '../time.ts';
import type { Occasion, WearLog } from '../types.ts';

const HALF_AS_MUCH_AFTER = 14 * DAY;

const getWeekday = (time: number) => new Date(getWardrobeDay(time)).getDay();

const getWeight = ({ at }: WearLog, now: number) =>
  0.5 ** (Math.max(0, now - at) / HALF_AS_MUCH_AFTER);

function findMostWorn(log: WearLog[], now: number) {
  const styles = OCCASIONS.map(occasion => {
    const worn = log.filter(entry => entry.occ === occasion);

    return {
      occasion,
      count: worn.length,
      weight: worn.reduce((sum, entry) => sum + getWeight(entry, now), 0),
    };
  });

  return styles.reduce((most, next) => (next.weight > most.weight ? next : most));
}

export function findUsualOccasion(log: WearLog[], now: number): Occasion {
  const weekday = getWeekday(now);
  const sameDays = log.filter(entry => getWeekday(entry.at) === weekday);
  const usual = findMostWorn(sameDays, now);
  const total = sameDays.reduce((sum, entry) => sum + getWeight(entry, now), 0);
  const isHabit = usual.count >= 2 && usual.weight > total / 2;
  return isHabit ? usual.occasion : findMostWorn(log, now).occasion;
}
