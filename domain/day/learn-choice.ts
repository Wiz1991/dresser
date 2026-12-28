import { getSlot } from '../clothes/kinds.ts';
import type { Item, Settings } from '../types.ts';

const MOST = 4;
const FADE = 0.95;
const FORGOTTEN = 0.1;

export function learnChoice(
  likes: Settings['likes'],
  worn: Item[],
  passed: Item[],
): Settings['likes'] {
  const wornIds = new Set(worn.map(item => item.id));
  const refused = passed.filter(item => !wornIds.has(item.id));
  if (!refused.length) {
    return likes;
  }

  const slots = new Set(refused.map(getSlot));
  const chosen = worn.filter(item => slots.has(getSlot(item)));

  const next = Object.fromEntries(
    Object.entries(likes)
      .map(([id, value]) => [id, value * FADE] as const)
      .filter(([, value]) => Math.abs(value) > FORGOTTEN),
  );

  for (const { id } of chosen) {
    next[id] = Math.min(MOST, (next[id] ?? 0) + 1);
  }

  for (const { id } of refused) {
    next[id] = Math.max(-MOST, (next[id] ?? 0) - 1);
  }

  return next;
}
