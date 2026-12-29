import type { DayStore } from './day-store.ts';

export function removePlan(store: DayStore, planId: string) {
  const plan = store.getOrFail('plan', planId);

  if (plan.source === 'calendar') {
    store.save('plan', { ...plan, hidden: true });
  } else {
    store.delete('plan', plan.id);
  }
}
