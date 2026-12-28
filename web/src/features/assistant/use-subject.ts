import type { Item } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

export interface Subject {
  name: string;
  item?: Item;
}

export function useSubject(id?: string): Subject | null {
  const { state, getItem } = useApp();

  if (!id) {
    return null;
  }

  const item = getItem(id);

  const name =
    item?.name ??
    state.trips.find(trip => trip.id === id)?.place ??
    state.plans.find(plan => plan.id === id)?.title;

  return name ? { name, item } : null;
}
