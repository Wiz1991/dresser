import type { Wash } from '../../../../domain/laundry/washes.ts';
import type { Item } from '../../../../domain/types.ts';
import type { Load, Run } from './loads.ts';

interface EntryBase {
  id: string;
  name: string;
  items: Item[];
  wash: Wash;
}

type RunEntry = EntryBase & { run: Run; load?: undefined };
type LoadEntry = EntryBase & { load: Load; run?: undefined };
export type LaundryEntry = RunEntry | LoadEntry;

const fromRun = (run: Run): RunEntry => ({
  id: run.id,
  name: run.name,
  items: run.items,
  wash: run.w,
  run,
});

const fromLoad = (load: Load): LoadEntry => ({
  id: load.w.id,
  name: load.w.name,
  items: load.w.items,
  wash: load.w,
  load,
});

export const isInMachine = (run: Run) => run.k === 'washing' || run.full;

export function listEntries(runs: Run[], loads: Load[]): LaundryEntry[] {
  const inMachine = runs.filter(isInMachine);
  const drying = runs.filter(run => !isInMachine(run));
  return [...inMachine.map(fromRun), ...loads.map(fromLoad), ...drying.map(fromRun)];
}
