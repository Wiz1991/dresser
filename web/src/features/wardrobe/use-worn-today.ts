import type { Item } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

export function useWornToday(item: Item) {
  const { state } = useApp();
  const outing = state.day.findLast(other => other.ids.includes(item.id));
  return outing && !outing.did[item.id] ? outing : undefined;
}
