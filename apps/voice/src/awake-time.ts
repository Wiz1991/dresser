const HOURS_A_MONTH = 20;
const MOST = HOURS_A_MONTH * 60 * 60_000;

export const SLEEPS_AFTER = 3 * 60_000;
const FALLING_ASLEEP = 60_000;

export interface AwakeTime {
  month: string;
  used: number;
  last: number;
}

export function countAwakeTime(before: AwakeTime | undefined, now: number): AwakeTime {
  const month = new Date(now).toISOString().slice(0, 7);
  const since = before ? Math.min(now - before.last, SLEEPS_AFTER + FALLING_ASLEEP) : 0;
  return { month, used: (before?.month === month ? before.used : 0) + since, last: now };
}

export const hasTimeLeft = ({ used }: AwakeTime) => used < MOST;
