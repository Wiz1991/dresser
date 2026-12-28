import type { Item, Plan, SavedOutfit, Settings, Trip, WearLog } from '../types.ts';

export interface DayRecords {
  item: Item;
  plan: Plan;
  trip: Trip;
  outfit: SavedOutfit;
}

type Kind = keyof DayRecords;

export interface DayStore {
  now(): number;
  newId(prefix: string): string;
  change(work: () => void): unknown;
  getAll<K extends Kind>(kind: K): DayRecords[K][];
  get<K extends Kind>(kind: K, id: string): DayRecords[K] | undefined;
  getOrFail<K extends Kind>(kind: K, id: string): DayRecords[K];
  save<K extends Kind>(kind: K, thing: DayRecords[K]): DayRecords[K];
  delete(kind: Kind, id: string): void;
  getValue<T>(key: string): T | null;
  setValue(key: string, value: unknown): void;
  getSettings(): Settings;
  setSettings(changes: Partial<Settings>): void;
  getWearLog(since: number): WearLog[];
  addLog(worn: WearLog): void;
}
