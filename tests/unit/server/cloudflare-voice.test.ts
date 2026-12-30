import { describe, expect, it } from 'vitest';
import { countAwakeTime, hasTimeLeft } from '../../../cloudflare/voice/awake-time.ts';

const MINUTE = 60_000;
const NOON = Date.UTC(2027, 0, 15, 12);

const speakEvery = (gap: number, times: number, start = NOON) => {
  let time = countAwakeTime(undefined, start);

  for (let i = 1; i <= times; i++) {
    time = countAwakeTime(time, start + i * gap);
  }

  return time;
};

describe('how long the voice is awake', () => {
  it('is the time between two sentences, as long as it does not fall asleep', () => {
    expect(speakEvery(MINUTE, 10).used).toBe(10 * MINUTE);
  });

  it('is only the time until it sleeps when nobody asks', () => {
    expect(speakEvery(60 * MINUTE, 10).used).toBe(40 * MINUTE);
  });

  it('stops at 20 hours a month, before Cloudflare’s free hours are used up', () => {
    expect(hasTimeLeft(speakEvery(4 * MINUTE, 299))).toBe(true);
    expect(hasTimeLeft(speakEvery(4 * MINUTE, 300))).toBe(false);
  });

  it('starts anew with the next month', () => {
    const full = speakEvery(4 * MINUTE, 300);
    const next = countAwakeTime(full, Date.UTC(2027, 1, 1, 8));

    expect(hasTimeLeft(next)).toBe(true);
    expect(next.used).toBeLessThanOrEqual(4 * MINUTE);
  });
});
