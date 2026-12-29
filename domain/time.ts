export const HOUR = 36e5;
export const DAY = 864e5;

const getNoon = (time: number) => new Date(time).setHours(12, 0, 0, 0);

export const getDaysBetween = (from: number, time: number) =>
  Math.round((getNoon(time) - getNoon(from)) / DAY);

export const addDays = (time: number, days: number) => {
  const date = new Date(time);
  date.setDate(date.getDate() + days);
  return date.getTime();
};

export const getDayName = (time: number, now = Date.now()) => {
  const daysAhead = getDaysBetween(now, time);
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

export const toDayKey = (time: number | Date = Date.now()) => {
  const date = new Date(time);
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};

export const formatClock = (time: number) =>
  new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

const DAY_STARTS_AT = 4;

const getWardrobeDate = (time: number) => {
  const date = new Date(time);
  date.setHours(date.getHours() - DAY_STARTS_AT);
  return date;
};

export const getWardrobeDay = (time: number) => getWardrobeDate(time).toDateString();
export const getDayEnd = (time: number) =>
  getWardrobeDate(time).setHours(24 + DAY_STARTS_AT, 0, 0, 0);
