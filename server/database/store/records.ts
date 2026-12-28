import { EventEmitter } from 'node:events';
import { and, desc, eq, getTableColumns, gte, inArray } from 'drizzle-orm';
import { AppError } from '../../../domain/app-error.ts';
import { isTracked, UNTRACKED_TYPES } from '../../../domain/clothes/kinds.ts';
import type { WearLog } from '../../../domain/types.ts';
import { getCurrentUserId } from '../../current-user.ts';
import type { Db } from '../db.ts';
import { type AnyTable, type Kind, type Kinds, TABLES, values, wearLog } from '../schema/index.ts';

const fromRow = (row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(row).filter(([column, value]) => column !== 'userId' && value !== null),
  );

const toRow = (table: AnyTable, thing: object) => {
  const fields = thing as Record<string, unknown>;

  return Object.fromEntries(
    Object.keys(getTableColumns(table)).map(column => [
      column,
      column === 'userId' ? getCurrentUserId() : (fields[column] ?? null),
    ]),
  );
};

function isVisible(kind: Kind, thing: any) {
  switch (kind) {
    case 'item':
      return isTracked(thing);
    case 'draft':
    case 'deal':
      return isTracked(thing.item);
    default:
      return true;
  }
}

export interface Before {
  docs: [kind: Kind, id: string, was: string | null][];
  kv: [key: string, was: string | null][];
  log: [id: string, was: string | null][];
}

const toJson = (thing: object | undefined) => (thing ? JSON.stringify(thing) : null);

const isOwnRecord = (table: AnyTable, id: string) =>
  and(eq(table.userId, getCurrentUserId()), eq(table.id, id));

export class Records extends EventEmitter {
  db: Db;
  protected before: Before | null = null;
  protected touched = false;

  constructor(db: Db) {
    super();
    this.db = db;
    this.setMaxListeners(200);
  }

  getAll<K extends Kind>(kind: K): Kinds[K][] {
    const table = TABLES[kind] as AnyTable;

    return this.db
      .select()
      .from(table)
      .where(eq(table.userId, getCurrentUserId()))
      .orderBy(table.id)
      .all()
      .map(row => fromRow(row) as unknown as Kinds[K])
      .filter(thing => isVisible(kind, thing));
  }

  get<K extends Kind>(kind: K, id: string): Kinds[K] | undefined {
    const thing = this.#stored(kind, id);
    return thing && isVisible(kind, thing) ? thing : undefined;
  }

  getOrFail<K extends Kind>(kind: K, id: string): Kinds[K] {
    const thing = this.get(kind, id);
    if (!thing) {
      throw new AppError(404, 'not_found', 'That is not here any more.');
    }

    return thing;
  }

  #stored<K extends Kind>(kind: K, id: string): Kinds[K] | undefined {
    const table = TABLES[kind] as AnyTable;
    const row = this.db.select().from(table).where(isOwnRecord(table, id)).get();
    return row && (fromRow(row) as unknown as Kinds[K]);
  }

  getUntrackedItems(): { id: string; sample: boolean }[] {
    const { item: items } = TABLES;

    return this.db
      .select({ id: items.id, sample: items.sample })
      .from(items)
      .where(and(eq(items.userId, getCurrentUserId()), inArray(items.type as any, UNTRACKED_TYPES)))
      .all()
      .map(item => ({ id: item.id, sample: !!item.sample }));
  }

  save<K extends Kind>(kind: K, thing: Kinds[K]) {
    const table = TABLES[kind] as AnyTable;
    const row = toRow(table, thing);
    this.#rememberThing(kind, thing.id);

    this.db
      .insert(table)
      .values(row)
      .onConflictDoUpdate({ target: [table.userId, table.id], set: row })
      .run();

    this.touched = true;
    return thing;
  }

  delete(kind: Kind, id: string) {
    const table = TABLES[kind] as AnyTable;
    this.#rememberThing(kind, id);
    this.db.delete(table).where(isOwnRecord(table, id)).run();
    this.touched = true;
  }

  #rememberThing(kind: Kind, id: string) {
    const isRemembered = this.before?.docs.some(
      ([otherKind, otherId]) => otherKind === kind && otherId === id,
    );
    if (this.before && !isRemembered) {
      this.before.docs.push([kind, id, toJson(this.#stored(kind, id))]);
    }
  }

  getValue<T>(key: string): T | null {
    const json = this.#storedValue(key);
    return json === null ? null : JSON.parse(json);
  }

  setValue(key: string, value: unknown) {
    if (this.before && !this.before.kv.some(([other]) => other === key)) {
      this.before.kv.push([key, this.#storedValue(key)]);
    }

    const userId = getCurrentUserId();
    this.touched = true;

    if (value === null || value === undefined) {
      this.db
        .delete(values)
        .where(and(eq(values.userId, userId), eq(values.key, key)))
        .run();

      return;
    }

    const json = JSON.stringify(value);

    this.db
      .insert(values)
      .values({ userId, key, value: json })
      .onConflictDoUpdate({ target: [values.userId, values.key], set: { value: json } })
      .run();
  }

  #storedValue(key: string): string | null {
    const row = this.db
      .select({ value: values.value })
      .from(values)
      .where(and(eq(values.userId, getCurrentUserId()), eq(values.key, key)))
      .get();

    return row?.value ?? null;
  }

  getWearLog(since: number): WearLog[] {
    return this.db
      .select()
      .from(wearLog)
      .where(and(eq(wearLog.userId, getCurrentUserId()), gte(wearLog.at, since)))
      .orderBy(desc(wearLog.at))
      .all()
      .map(row => fromRow(row) as unknown as WearLog);
  }

  addLog(worn: WearLog) {
    if (this.before && !this.before.log.some(([other]) => other === worn.id)) {
      this.before.log.push([worn.id, toJson(this.#storedLog(worn.id))]);
    }

    const row = toRow(wearLog, worn) as typeof wearLog.$inferInsert;

    this.db
      .insert(wearLog)
      .values(row)
      .onConflictDoUpdate({ target: [wearLog.userId, wearLog.id], set: row })
      .run();

    this.touched = true;
  }

  protected deleteLog(id: string) {
    this.db.delete(wearLog).where(isOwnRecord(wearLog, id)).run();
  }

  #storedLog(id: string) {
    const row = this.db.select().from(wearLog).where(isOwnRecord(wearLog, id)).get();
    return row && fromRow(row);
  }
}
