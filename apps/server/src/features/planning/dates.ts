export function getLocalTime(timeZone: string) {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });

  return {
    dateOf: (time: number) => date.format(time),
    hourOf: (time: number) => +hour.format(time),
  };
}

export const isDaytime = (hour: number) => hour >= 9 && hour <= 21;
