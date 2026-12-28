import { afterEach, vi } from 'vitest';

export const december = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();

export const setClock = (time: number) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(time);
};

afterEach(() => {
  vi.useRealTimers();
});
