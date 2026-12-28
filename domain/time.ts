// Moments and days, in local time.

export const HOUR = 36e5;
export const DAY = 864e5;

const getNoon = (time: number) => new Date(time).setHours(12, 0, 0, 0);
/** How many days `time` is after `from`, by the calendar. */
export const daysBetween = (from: number, time: number) =>
  Math.round((getNoon(time) - getNoon(from)) / DAY);

export const getDayName = (time: number, now = Date.now()) => {
  const daysAhead = daysBetween(now, time);
  if (daysAhead <= 0) {
    return 'today';
  }
  if (daysAhead === 1) {
    return 'tomorrow';
  }
  return new Date(time)
    .toLocaleDateString('en-GB', {
      weekday: 'short',
      ...(daysAhead > 6 && { day: 'numeric', month: 'short' }),
    })
    .replace(',', '');
};

/** YYYY-MM-DD. */
export const toDayKey = (time: number | Date = Date.now()) => {
  const date = new Date(time);
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};
/** 09:05 */
export const formatClock = (time: number) =>
  new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The day turns at 04:00, so a late night still belongs to the evening before. */
export const getWardrobeDay = (time: number) => new Date(time - 4 * HOUR).toDateString();
/** Clothes come off at the end of the day. The day turns at 04:00. */
export const getDayEnd = (time: number) => new Date(time - 4 * HOUR).setHours(28, 0, 0, 0);
