export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const pause = (milliseconds: number) =>
  new Promise<void>(resolve => setTimeout(resolve, milliseconds));

export function zoneAt(hour: number) {
  let offset = hour - new Date().getUTCHours();
  if (offset < -12) {
    offset += 24;
  }
  if (offset > 14) {
    offset -= 24;
  }
  if (offset === 0) {
    return 'UTC';
  }

  const sign = offset > 0 ? '-' : '+';
  return `Etc/GMT${sign}${Math.abs(offset)}`;
}

export const testZone = () => process.env.E2E_TZ ?? 'Europe/London';
