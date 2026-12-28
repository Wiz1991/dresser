// What the day needs to read and write. On the server that is the database, in the browser the last known state, so that a change made without a connection shows what the server will make of it.
import type { Item, Plan, SavedOutfit, Settings, Trip, WearLog } from '../types.ts';

export interface DayRecords {
  item: Item;
  plan: Plan;
  trip: Trip;
  outfit: SavedOutfit;
}
type Kind = keyof DayRecords;

export interface DayStore {
  /** When this was done. Earlier than the clock says for a change that waited for a connection. */
  now(): number;
  /** The same change gives the same ids, here and there. */
  newId(prefix: string): string;
  /** All of it, or nothing when it fails. */
  change(work: () => void): unknown;
  getAll<K extends Kind>(kind: K): DayRecords[K][];
  get<K extends Kind>(kind: K, id: string): DayRecords[K] | undefined;
  /** Throws a Fail when it is not there. */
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
